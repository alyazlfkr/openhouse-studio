import type { BgmMood, BgmTrack } from "@revs/shared-types";

export interface BgmSynthProfile {
  trackId: string;
  mood: BgmMood;
  rootHz: number;
  chordSemitones: readonly (readonly number[])[];
  waveform: OscillatorType;
  accentLabelId: string;
  accentLabelEn: string;
  descriptionId: string;
  descriptionEn: string;
}

function generateBeatTimestampsMs(bpm: number, durationMs: number): number[] {
  const intervalMs = 60_000 / bpm;
  const beats: number[] = [];
  for (let t = 0; t <= durationMs; t += intervalMs) {
    beats.push(Math.round(t));
  }
  return beats;
}

export const CURATED_BGM_TRACKS: readonly BgmTrack[] = [
  {
    id: "luxury-calm-01",
    title: "Golden Ridge Piano",
    mood: "luxury-calm",
    bpm: 84,
    durationMs: 45_000,
    urlOrPath: "synth://luxury-calm-01",
    beatTimestampsMs: generateBeatTimestampsMs(84, 45_000),
    license: "CC0",
  },
  {
    id: "modern-upbeat-01",
    title: "Skyline Daylight",
    mood: "modern-upbeat",
    bpm: 112,
    durationMs: 45_000,
    urlOrPath: "synth://modern-upbeat-01",
    beatTimestampsMs: generateBeatTimestampsMs(112, 45_000),
    license: "CC0",
  },
  {
    id: "warm-acoustic-01",
    title: "Courtyard Morning",
    mood: "warm-acoustic",
    bpm: 96,
    durationMs: 45_000,
    urlOrPath: "synth://warm-acoustic-01",
    beatTimestampsMs: generateBeatTimestampsMs(96, 45_000),
    license: "CC0",
  },
  {
    id: "promo-drive-01",
    title: "Open House Pulse",
    mood: "promo-drive",
    bpm: 124,
    durationMs: 45_000,
    urlOrPath: "synth://promo-drive-01",
    beatTimestampsMs: generateBeatTimestampsMs(124, 45_000),
    license: "CC0",
  },
] as const;

export const CURATED_BGM_SYNTH_PROFILES: Record<string, BgmSynthProfile> = {
  "luxury-calm-01": {
    trackId: "luxury-calm-01",
    mood: "luxury-calm",
    rootHz: 220, // A3
    chordSemitones: [
      [0, 3, 7, 10], // Am7
      [5, 9, 12, 16], // Fmaj7
      [3, 7, 10, 14], // Cmaj7/E feel
      [2, 5, 9, 12], // Dm7
    ],
    waveform: "sine",
    accentLabelId: "Tenang & Mewah",
    accentLabelEn: "Serene & Luxury",
    descriptionId: "Rhodes FM hangat, petikan senar lembut, bass dalam, & reverb ruang untuk villa dan arsitektur editorial.",
    descriptionEn: "Warm FM Rhodes, delicate nylon plucks, deep bass, & room reverb for luxury villas and architectural showcases.",
  },
  "modern-upbeat-01": {
    trackId: "modern-upbeat-01",
    mood: "modern-upbeat",
    rootHz: 261.63, // C4
    chordSemitones: [
      [0, 4, 7, 11], // Cmaj7
      [9, 12, 16, 19], // Am7
      [5, 9, 12, 16], // Fmaj7
      [7, 11, 14, 17], // G7
    ],
    waveform: "triangle",
    accentLabelId: "Modern & Segar",
    accentLabelEn: "Crisp & Modern",
    descriptionId: "Rhodes cerah, groove rimshot ringan, dan bass urban untuk apartemen kota & akses komuter.",
    descriptionEn: "Crisp FM Rhodes, brushed rimshot groove, and clean bass pulse for city condos and modern listings.",
  },
  "warm-acoustic-01": {
    trackId: "warm-acoustic-01",
    mood: "warm-acoustic",
    rootHz: 246.94, // B3
    chordSemitones: [
      [0, 4, 7, 11],
      [7, 11, 14, 18],
      [4, 7, 11, 14],
      [2, 6, 9, 12],
    ],
    waveform: "triangle",
    accentLabelId: "Hangat & Keluarga",
    accentLabelEn: "Warm & Acoustic",
    descriptionId: "Arpeggio gitar nilon akustik, bass hangat, dan shaker halus untuk hunian keluarga & cluster asri.",
    descriptionEn: "Plucked nylon acoustic arpeggios, warm bass, and subtle brushed shaker for family homes and photo reels.",
  },
  "promo-drive-01": {
    trackId: "promo-drive-01",
    mood: "promo-drive",
    rootHz: 293.66, // D4
    chordSemitones: [
      [0, 3, 7, 10],
      [8, 12, 15, 19],
      [3, 7, 10, 14],
      [5, 9, 12, 15],
    ],
    waveform: "sawtooth",
    accentLabelId: "Energik & Promo",
    accentLabelEn: "Punchy & Promo",
    descriptionId: "Tempo cepat 124 BPM dengan kick punchy, rimshot groove, dan pluck energik untuk flash promo & launching.",
    descriptionEn: "Punchy 124 BPM drive with tight kick, backbeat rimshot, and bright plucks built for scroll-stoppers and promos.",
  },
};

export function getBgmTrackById(id: string): BgmTrack {
  return CURATED_BGM_TRACKS.find((track) => track.id === id) ?? CURATED_BGM_TRACKS[0];
}

export function getBgmSynthProfile(trackId: string): BgmSynthProfile {
  return CURATED_BGM_SYNTH_PROFILES[trackId] ?? CURATED_BGM_SYNTH_PROFILES["luxury-calm-01"];
}
