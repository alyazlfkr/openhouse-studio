export const STANDARD_WAV_SAMPLE_RATE = 48000 as const;
export const STANDARD_WAV_CHANNELS = 1 as const;
export const STANDARD_WAV_BITS_PER_SAMPLE = 16 as const;

export interface DecodedWavPcm16 {
  sampleRateHz: number;
  channels: number;
  bitsPerSample: 16;
  samples: Int16Array;
  durationMs: number;
}

export interface ConcatWavOptions {
  silenceGapMs?: number;
  targetSampleRateHz?: number;
}

function writeAscii(bytes: Uint8Array, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    bytes[offset + i] = text.charCodeAt(i) & 0xff;
  }
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function makeDataView(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function encodePcm16Wav(
  samples: Int16Array,
  sampleRateHz: number = STANDARD_WAV_SAMPLE_RATE,
  channels: number = STANDARD_WAV_CHANNELS,
): Uint8Array {
  if (!Number.isInteger(sampleRateHz) || sampleRateHz <= 0) {
    throw new Error(`Invalid WAV sample rate: ${sampleRateHz}`);
  }
  if (!Number.isInteger(channels) || channels <= 0) {
    throw new Error(`Invalid WAV channel count: ${channels}`);
  }

  const bitsPerSample = STANDARD_WAV_BITS_PER_SAMPLE;
  const blockAlign = channels * (bitsPerSample / 8);
  const byteRate = sampleRateHz * blockAlign;
  const dataSize = samples.length * 2;
  const riffSize = 36 + dataSize;

  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);

  writeAscii(bytes, 0, "RIFF");
  view.setUint32(4, riffSize, true);
  writeAscii(bytes, 8, "WAVE");

  writeAscii(bytes, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRateHz, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  writeAscii(bytes, 36, "data");
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < samples.length; i += 1) {
    view.setInt16(44 + i * 2, samples[i], true);
  }

  return bytes;
}

export function decodeWavPcm16(wavInput: Uint8Array): DecodedWavPcm16 {
  if (wavInput.byteLength < 44) {
    throw new Error(`Invalid WAV buffer: expected at least 44 bytes, got ${wavInput.byteLength}`);
  }

  const riff = readAscii(wavInput, 0, 4);
  const wave = readAscii(wavInput, 8, 4);
  if (riff !== "RIFF" || wave !== "WAVE") {
    throw new Error(`Invalid WAV header: expected RIFF/WAVE, got ${riff}/${wave}`);
  }

  const view = makeDataView(wavInput);

  let audioFormat: number | undefined;
  let channels: number | undefined;
  let sampleRateHz: number | undefined;
  let bitsPerSample: number | undefined;
  let dataOffset: number | undefined;
  let dataSize: number | undefined;

  let offset = 12;
  while (offset + 8 <= wavInput.byteLength) {
    const chunkId = readAscii(wavInput, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkBodyStart = offset + 8;

    if (chunkId === "fmt ") {
      if (chunkBodyStart + 16 > wavInput.byteLength) {
        throw new Error("Truncated WAV fmt chunk");
      }
      audioFormat = view.getUint16(chunkBodyStart, true);
      channels = view.getUint16(chunkBodyStart + 2, true);
      sampleRateHz = view.getUint32(chunkBodyStart + 4, true);
      bitsPerSample = view.getUint16(chunkBodyStart + 14, true);
    } else if (chunkId === "data") {
      dataOffset = chunkBodyStart;
      dataSize = Math.min(chunkSize, wavInput.byteLength - chunkBodyStart);
    }

    if (audioFormat !== undefined && dataOffset !== undefined) {
      break;
    }

    // Chunks are word-aligned (even byte boundary)
    const paddedSize = chunkSize + (chunkSize % 2);
    const nextOffset = chunkBodyStart + paddedSize;
    if (!Number.isFinite(nextOffset) || nextOffset <= offset) {
      break;
    }
    offset = nextOffset;
  }

  if (
    audioFormat === undefined ||
    channels === undefined ||
    sampleRateHz === undefined ||
    bitsPerSample === undefined
  ) {
    throw new Error("WAV missing fmt chunk");
  }
  if (audioFormat !== 1) {
    throw new Error(`Unsupported WAV audio format ${audioFormat}; expected PCM (1)`);
  }
  if (!Number.isInteger(channels) || channels <= 0) {
    throw new Error(`Invalid WAV channel count: ${channels}`);
  }
  if (!Number.isInteger(sampleRateHz) || sampleRateHz <= 0) {
    throw new Error(`Invalid WAV sample rate: ${sampleRateHz}`);
  }
  if (bitsPerSample !== 16) {
    throw new Error(`Unsupported WAV bit depth ${bitsPerSample}; expected 16-bit PCM`);
  }
  if (dataOffset === undefined || dataSize === undefined) {
    throw new Error("WAV missing data chunk");
  }

  const sampleCount = Math.floor(dataSize / 2);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    samples[i] = view.getInt16(dataOffset + i * 2, true);
  }

  const frames = sampleCount / channels;
  const durationMs = Math.round((frames / sampleRateHz) * 1000);

  return {
    sampleRateHz,
    channels,
    bitsPerSample: 16,
    samples,
    durationMs,
  };
}

export function downmixToMonoPcm16(samples: Int16Array, channels: number): Int16Array {
  if (channels <= 1) {
    return samples;
  }
  const frames = Math.floor(samples.length / channels);
  const mono = new Int16Array(frames);
  for (let frame = 0; frame < frames; frame += 1) {
    let sum = 0;
    const base = frame * channels;
    for (let ch = 0; ch < channels; ch += 1) {
      sum += samples[base + ch];
    }
    mono[frame] = Math.max(-32768, Math.min(32767, Math.round(sum / channels)));
  }
  return mono;
}

export function resampleMonoPcm16(
  samples: Int16Array,
  fromRateHz: number,
  toRateHz: number,
): Int16Array {
  if (!Number.isFinite(fromRateHz) || fromRateHz <= 0) {
    throw new Error(`Invalid source sample rate: ${fromRateHz}`);
  }
  if (!Number.isFinite(toRateHz) || toRateHz <= 0) {
    throw new Error(`Invalid target sample rate: ${toRateHz}`);
  }
  if (samples.length === 0) {
    return new Int16Array(0);
  }
  if (fromRateHz === toRateHz) {
    return samples;
  }
  const ratio = fromRateHz / toRateHz;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Int16Array(outLength);

  for (let i = 0; i < outLength; i += 1) {
    const srcPos = i * ratio;
    const idx0 = Math.floor(srcPos);
    const idx1 = Math.min(samples.length - 1, idx0 + 1);
    const frac = srcPos - idx0;
    const v = samples[idx0] * (1 - frac) + samples[idx1] * frac;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(v)));
  }
  return out;
}

export function normalizeRawPcm16BufferToWav(
  rawPcmBytes: Uint8Array,
  sourceSampleRateHz: number = 24000,
  sourceChannels: number = 1,
  targetSampleRateHz: number = STANDARD_WAV_SAMPLE_RATE,
): Uint8Array {
  const view = makeDataView(rawPcmBytes);
  const sampleCount = Math.floor(rawPcmBytes.byteLength / 2);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    samples[i] = view.getInt16(i * 2, true);
  }
  const mono = downmixToMonoPcm16(samples, sourceChannels);
  const resampled = resampleMonoPcm16(mono, sourceSampleRateHz, targetSampleRateHz);
  return encodePcm16Wav(resampled, targetSampleRateHz, STANDARD_WAV_CHANNELS);
}

export function normalizeWavToStandard48kMono(wavInput: Uint8Array): Uint8Array {
  const decoded = decodeWavPcm16(wavInput);
  if (
    decoded.sampleRateHz === STANDARD_WAV_SAMPLE_RATE &&
    decoded.channels === STANDARD_WAV_CHANNELS
  ) {
    return encodePcm16Wav(decoded.samples, STANDARD_WAV_SAMPLE_RATE, STANDARD_WAV_CHANNELS);
  }
  const mono = downmixToMonoPcm16(decoded.samples, decoded.channels);
  const resampled = resampleMonoPcm16(mono, decoded.sampleRateHz, STANDARD_WAV_SAMPLE_RATE);
  return encodePcm16Wav(resampled, STANDARD_WAV_SAMPLE_RATE, STANDARD_WAV_CHANNELS);
}

export function createSilenceSamples(
  durationMs: number,
  sampleRateHz: number = STANDARD_WAV_SAMPLE_RATE,
): Int16Array {
  const count = Math.max(0, Math.round((durationMs / 1000) * sampleRateHz));
  return new Int16Array(count);
}

export function createToneSamples(
  durationMs: number,
  frequencyHz: number = 330,
  amplitude: number = 0.28,
  sampleRateHz: number = STANDARD_WAV_SAMPLE_RATE,
): Int16Array {
  const count = Math.max(0, Math.round((durationMs / 1000) * sampleRateHz));
  const samples = new Int16Array(count);
  const clampedAmp = Math.max(0, Math.min(1, amplitude));
  const fadeSamples = Math.min(Math.floor(count / 4), Math.round(sampleRateHz * 0.015));

  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRateHz;
    let env = 1;
    if (fadeSamples > 0 && i < fadeSamples) {
      env = i / fadeSamples;
    } else if (fadeSamples > 0 && i >= count - fadeSamples) {
      env = (count - 1 - i) / fadeSamples;
    }
    const wave =
      0.72 * Math.sin(2 * Math.PI * frequencyHz * t) +
      0.28 * Math.sin(2 * Math.PI * frequencyHz * 2 * t);
    samples[i] = Math.round(wave * clampedAmp * env * 32767);
  }
  return samples;
}

export function concatWavSegments(
  segments: Uint8Array[],
  options?: ConcatWavOptions,
): Uint8Array {
  if (segments.length === 0) {
    const rate = options?.targetSampleRateHz ?? STANDARD_WAV_SAMPLE_RATE;
    return encodePcm16Wav(new Int16Array(0), rate, STANDARD_WAV_CHANNELS);
  }

  const decoded = segments.map((seg) => decodeWavPcm16(seg));
  const targetRate =
    options?.targetSampleRateHz ?? decoded[0].sampleRateHz ?? STANDARD_WAV_SAMPLE_RATE;
  const silenceGapMs = Math.max(0, options?.silenceGapMs ?? 0);
  const gapSamples = createSilenceSamples(silenceGapMs, targetRate);

  const normalizedChunks = decoded.map((d) => {
    const mono = downmixToMonoPcm16(d.samples, d.channels);
    return resampleMonoPcm16(mono, d.sampleRateHz, targetRate);
  });

  const totalLength =
    normalizedChunks.reduce((acc, chunk) => acc + chunk.length, 0) +
    gapSamples.length * Math.max(0, normalizedChunks.length - 1);

  const merged = new Int16Array(totalLength);
  let cursor = 0;
  for (let i = 0; i < normalizedChunks.length; i += 1) {
    const chunk = normalizedChunks[i];
    merged.set(chunk, cursor);
    cursor += chunk.length;
    if (i < normalizedChunks.length - 1 && gapSamples.length > 0) {
      merged.set(gapSamples, cursor);
      cursor += gapSamples.length;
    }
  }

  return encodePcm16Wav(merged, targetRate, STANDARD_WAV_CHANNELS);
}

export function sliceWavSegment(
  wavInput: Uint8Array,
  startMs: number,
  endMs: number,
): Uint8Array {
  const decoded = decodeWavPcm16(wavInput);
  const totalFrames = Math.floor(decoded.samples.length / decoded.channels);
  const clampedStartMs = Math.max(0, Math.min(decoded.durationMs, startMs));
  const clampedEndMs = Math.max(clampedStartMs, Math.min(decoded.durationMs, endMs));

  const startFrame = Math.min(
    totalFrames,
    Math.max(0, Math.round((clampedStartMs / 1000) * decoded.sampleRateHz)),
  );
  const endFrame = Math.min(
    totalFrames,
    Math.max(startFrame, Math.round((clampedEndMs / 1000) * decoded.sampleRateHz)),
  );

  const sliced = decoded.samples.subarray(
    startFrame * decoded.channels,
    endFrame * decoded.channels,
  );
  return encodePcm16Wav(new Int16Array(sliced), decoded.sampleRateHz, decoded.channels);
}

export function isWavBuffer(input: Uint8Array): boolean {
  return (
    input.byteLength >= 12 &&
    readAscii(input, 0, 4) === "RIFF" &&
    readAscii(input, 8, 4) === "WAVE"
  );
}
