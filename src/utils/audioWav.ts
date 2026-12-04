/**
 * Pure Web Audio PCM-to-WAV (16kHz mono 16-bit LE) encoding and
 * voice-activity energy detection helpers.
 */

export interface SpeechActivityMetrics {
  rms: number;
  peak: number;
  isSpeech: boolean;
}

export interface EncodedWavResult {
  wavBytes: Uint8Array;
  sampleRate: number;
  sampleCount: number;
  durationMs: number;
  peakAmplitude: number;
  rmsAmplitude: number;
}

/**
 * Computes RMS and peak amplitude for a Float32 PCM frame.
 */
export function detectSpeechActivity(
  samples: Float32Array,
  threshold = 0.015
): SpeechActivityMetrics {
  if (samples.length === 0) {
    return { rms: 0, peak: 0, isSpeech: false };
  }
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i];
    const abs = v < 0 ? -v : v;
    if (abs > peak) peak = abs;
    sumSq += v * v;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  return {
    rms,
    peak,
    isSpeech: rms >= threshold || peak >= threshold * 2.5,
  };
}

/**
 * Downsamples Float32 mono audio to targetSampleRate using box-filter averaging
 * to avoid aliasing artifacts when converting 44.1kHz/48kHz mic streams to 16kHz.
 */
export function downsampleBuffer(
  buffer: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): Float32Array {
  if (buffer.length === 0) return new Float32Array(0);
  if (inputSampleRate <= targetSampleRate || targetSampleRate <= 0) {
    return buffer;
  }
  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.max(1, Math.round(buffer.length / ratio));
  const result = new Float32Array(newLength);

  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.min(
      buffer.length,
      Math.round((offsetResult + 1) * ratio)
    );
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i += 1) {
      accum += buffer[i];
      count += 1;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

export function trimSilence(
  samples: Float32Array,
  sampleRate: number,
  threshold = 0.008,
  padMs = 160
): Float32Array {
  if (samples.length === 0) return samples;
  let firstSpeech = -1;
  let lastSpeech = -1;
  for (let i = 0; i < samples.length; i += 1) {
    const abs = samples[i] < 0 ? -samples[i] : samples[i];
    if (abs >= threshold) {
      if (firstSpeech === -1) firstSpeech = i;
      lastSpeech = i;
    }
  }
  if (firstSpeech === -1 || lastSpeech === -1) {
    return samples;
  }
  const padSamples = Math.round((sampleRate * padMs) / 1000);
  const start = Math.max(0, firstSpeech - padSamples);
  const end = Math.min(samples.length, lastSpeech + padSamples + 1);
  // Only slice if we trim meaningful excess silence (> 200ms)
  if (samples.length - (end - start) < Math.round(sampleRate * 0.2)) {
    return samples;
  }
  return samples.subarray(start, end);
}

/**
 * Concatenates captured Float32 PCM chunks, downsamples to 16kHz mono,
 * trims excess leading/trailing silence, and encodes a standards-compliant 44-byte RIFF PCM16 WAV file.
 */
export function encodeWavPcm16(
  chunks: Float32Array[],
  inputSampleRate: number,
  targetSampleRate = 16000
): EncodedWavResult {
  let totalLength = 0;
  for (const chunk of chunks) {
    totalLength += chunk.length;
  }

  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  const effectiveRate = inputSampleRate > targetSampleRate ? targetSampleRate : Math.round(inputSampleRate || targetSampleRate);
  const resampledRaw =
    inputSampleRate > targetSampleRate
      ? downsampleBuffer(merged, inputSampleRate, targetSampleRate)
      : merged;

  const resampled = trimSilence(resampledRaw, effectiveRate);
  const { rms, peak } = detectSpeechActivity(resampled);

  // Normalize very quiet microphones gently (up to 4x gain) if non-silent,
  // so distant laptop mics transcribe reliably without clipping.
  const gain = peak > 0.004 && peak < 0.2 ? Math.min(4, 0.45 / peak) : 1;

  const dataByteLength = resampled.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeString = (byteOffset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(byteOffset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, effectiveRate, true);
  view.setUint32(28, effectiveRate * 2, true); // byte rate = sampleRate * channels * 2
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // 16-bit samples
  writeString(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let sampleOffset = 44;
  for (let i = 0; i < resampled.length; i += 1) {
    const s = Math.max(-1, Math.min(1, resampled[i] * gain));
    view.setInt16(sampleOffset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    sampleOffset += 2;
  }

  return {
    wavBytes: new Uint8Array(buffer),
    sampleRate: effectiveRate,
    sampleCount: resampled.length,
    durationMs: effectiveRate > 0 ? Math.round((resampled.length / effectiveRate) * 1000) : 0,
    peakAmplitude: peak,
    rmsAmplitude: rms,
  };
}

/**
 * Converts a Uint8Array to base64 safely in chunks (avoids call-stack overflow on large recordings).
 */
export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  const CHUNK_SIZE = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const sub = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}
