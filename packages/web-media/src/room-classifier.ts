import type { RoomCategory } from "@revs/shared-types";

export const SUPPORTED_VIDEO_EXTENSIONS = new Set<string>([".mp4", ".mov", ".webm"]);
export const SUPPORTED_PHOTO_EXTENSIONS = new Set<string>([".jpg", ".jpeg", ".png", ".webp"]);
export const SUPPORTED_MEDIA_EXTENSIONS = new Set<string>([
  ...SUPPORTED_VIDEO_EXTENSIONS,
  ...SUPPORTED_PHOTO_EXTENSIONS,
]);

function extractExtension(fileNameOrPath: string): string {
  const normalized = fileNameOrPath.replace(/\\/g, "/");
  const base = normalized.split("/").pop() ?? "";
  const dotIdx = base.lastIndexOf(".");
  if (dotIdx <= 0) return "";
  return base.slice(dotIdx).toLowerCase();
}

/**
 * Returns `"video"`, `"photo"`, or `null` based on file extension or MIME type.
 */
export function detectMediaKind(
  fileNameOrPath: string,
  mimeType?: string,
): "video" | "photo" | null {
  const mime = (mimeType ?? "").trim().toLowerCase();
  if (mime.startsWith("video/")) {
    return "video";
  }
  if (mime.startsWith("image/")) {
    return "photo";
  }

  const ext = extractExtension(fileNameOrPath);
  if (SUPPORTED_VIDEO_EXTENSIONS.has(ext)) {
    return "video";
  }
  if (SUPPORTED_PHOTO_EXTENSIONS.has(ext)) {
    return "photo";
  }
  return null;
}

interface RoomRule {
  category: RoomCategory;
  patterns: RegExp[];
}

/**
 * Ordered from most specific compound phrases to broader keywords so
 * e.g. "kamar mandi" classifies as bathroom rather than bedroom ("kamar"),
 * and "kolam renang" classifies as pool rather than outdoor.
 */
const ROOM_CATEGORY_RULES: RoomRule[] = [
  {
    category: "floorplan",
    patterns: [
      /\bfloor[\s_-]*plan\b/,
      /\bsite[\s_-]*plan\b/,
      /\bmaster[\s_-]*plan\b/,
      /\bdenah\b/,
      /\bblueprint\b/,
      /\blayout\b/,
      /\bpeta\b/,
      /\btype[\s_-]*plan\b/,
    ],
  },
  {
    category: "bathroom",
    patterns: [
      /\bkamar[\s_-]*mandi\b/,
      /\bpowder[\s_-]*room\b/,
      /\bbath[\s_-]*room\b/,
      /\bbathroom\b/,
      /\bensuite\b/,
      /\bbathtub\b/,
      /\bshower\b/,
      /\btoilet\b/,
      /\bwastafel\b/,
      /\bwc\b/,
      /\bbath\b/,
      /\bkm\d*\b/,
    ],
  },
  {
    category: "pool",
    patterns: [
      /\bkolam[\s_-]*renang\b/,
      /\bswimming[\s_-]*pool\b/,
      /\binfinity[\s_-]*pool\b/,
      /\bplunge[\s_-]*pool\b/,
      /\bpoolside\b/,
      /\bkolam\b/,
      /\brenang\b/,
      /\bpool\b/,
      /\bjacuzzi\b/,
    ],
  },
  {
    category: "kitchen",
    patterns: [
      /\bkitchen[\s_-]*set\b/,
      /\bkitchenette\b/,
      /\bkitchen\b/,
      /\bdapur[\s_-]*bersih\b/,
      /\bdapur[\s_-]*kotor\b/,
      /\bdapur\b/,
      /\bpantry\b/,
      /\bmasak\b/,
    ],
  },
  {
    category: "bedroom",
    patterns: [
      /\bmaster[\s_-]*bed(?:room)?\b/,
      /\bkamar[\s_-]*utama\b/,
      /\bkamar[\s_-]*tidur\b/,
      /\bkamar[\s_-]*anak\b/,
      /\bguest[\s_-]*room\b/,
      /\bkids[\s_-]*room\b/,
      /\bbed[\s_-]*room\b/,
      /\bbedroom\b/,
      /\bsuite\b/,
      /\btidur\b/,
      /\bkamar\b/,
      /\bkmr\d*\b/,
      /\bkt\d*\b/,
      /\bbed\b/,
    ],
  },
  {
    category: "living",
    patterns: [
      /\bliving[\s_-]*room\b/,
      /\bfamily[\s_-]*room\b/,
      /\bdining[\s_-]*room\b/,
      /\bruang[\s_-]*tamu\b/,
      /\bruang[\s_-]*keluarga\b/,
      /\bruang[\s_-]*makan\b/,
      /\bruang[\s_-]*tengah\b/,
      /\br[\s_-]*tamu\b/,
      /\brtamu\b/,
      /\bliving\b/,
      /\bkeluarga\b/,
      /\btamu\b/,
      /\bdining\b/,
      /\blounge\b/,
      /\bfoyer\b/,
      /\bsalon\b/,
    ],
  },
  {
    category: "facade",
    patterns: [
      /\btampak[\s_-]*depan\b/,
      /\brumah[\s_-]*depan\b/,
      /\bfront[\s_-]*view\b/,
      /\bexterior\b/,
      /\beksterior\b/,
      /\bfacade\b/,
      /\bfasad\b/,
      /\bcarport\b/,
      /\bgarasi\b/,
      /\bgarage\b/,
      /\bgerbang\b/,
      /\bentrance\b/,
      /\bgate\b/,
      /\bdepan\b/,
      /\bfront\b/,
      /\bcurb\b/,
      /\bbuilding\b/,
      /\bgedung\b/,
      /\btower\b/,
    ],
  },
  {
    category: "outdoor",
    patterns: [
      /\bback[\s_-]*yard\b/,
      /\bbackyard\b/,
      /\broof[\s_-]*top\b/,
      /\brooftop\b/,
      /\bcourtyard\b/,
      /\bbalcony\b/,
      /\bbalkon\b/,
      /\bterrace\b/,
      /\bteras\b/,
      /\bpatio\b/,
      /\bgarden\b/,
      /\btaman\b/,
      /\bhalaman\b/,
      /\bgazebo\b/,
      /\boutdoor\b/,
      /\byard\b/,
      /\bdeck\b/,
      /\blawn\b/,
      /\bpemandangan\b/,
      /\bview\b/,
    ],
  },
  {
    category: "facility",
    patterns: [
      /\bclub[\s_-]*house\b/,
      /\bclubhouse\b/,
      /\bplay[\s_-]*ground\b/,
      /\bplayground\b/,
      /\btaman[\s_-]*bermain\b/,
      /\bpos[\s_-]*satpam\b/,
      /\bsecurity\b/,
      /\bfacilit(?:y|ies)\b/,
      /\bfasilitas\b/,
      /\bamenit(?:y|ies)\b/,
      /\bfitness\b/,
      /\bgym\b/,
      /\blobby\b/,
      /\blobi\b/,
      /\bmushola\b/,
      /\bmasjid\b/,
      /\bjogging\b/,
      /\bcoworking\b/,
      /\bcluster\b/,
      /\bkomplek\b/,
      /\bakses\b/,
      /\baccess\b/,
      /\bstasiun\b/,
      /\bstation\b/,
      /\bmrt\b/,
      /\blrt\b/,
      /\btoll?\b/,
      /\bmall\b/,
      /\belevator\b/,
      /\blift\b/,
    ],
  },
];

function normalizeForClassification(segment: string): string {
  return segment
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchCategoryInText(normalizedText: string): RoomCategory | null {
  if (!normalizedText) {
    return null;
  }
  for (const rule of ROOM_CATEGORY_RULES) {
    for (const pattern of rule.patterns) {
      if (pattern.test(normalizedText)) {
        return rule.category;
      }
    }
  }
  return null;
}

/**
 * Pure-TS bilingual (EN + ID) room classifier from a filename or relative path.
 * Checks the filename first; falls back to parent and grandparent folder names if ambiguous.
 */
export function inferRoomCategory(filePathOrName: string): RoomCategory {
  const normalizedPath = filePathOrName.replace(/\\/g, "/");
  const segments = normalizedPath.split("/").filter(Boolean);
  if (segments.length === 0) {
    return "other";
  }

  const baseWithExt = segments[segments.length - 1];
  const baseNoExt = baseWithExt.replace(/\.[^.]+$/, "");

  const fromFilename = matchCategoryInText(normalizeForClassification(baseNoExt));
  if (fromFilename) {
    return fromFilename;
  }

  const parentSegments = segments.slice(0, -1);
  const maxParentLevels = Math.min(2, parentSegments.length);
  for (let i = 1; i <= maxParentLevels; i += 1) {
    const folderName = parentSegments[parentSegments.length - i];
    const fromFolder = matchCategoryInText(normalizeForClassification(folderName));
    if (fromFolder) {
      return fromFolder;
    }
  }

  return "other";
}
