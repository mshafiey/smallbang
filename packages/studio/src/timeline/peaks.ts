import { decodeWav } from "smallbang-sound-engine";

export interface ClipAsset { durationSec: number; peaks: Float32Array }

// Fixed-resolution min/max pairs for waveform drawing: computed once per clip, cached upstream,
// so draw cost stays flat regardless of WAV length.
export function computePeaks(samples: Float32Array, buckets = 1024): Float32Array {
  if (samples.length === 0) return new Float32Array(0);
  const n = Math.max(1, Math.min(buckets, samples.length)); // buckets ≤ 0 → one min/max pair, never empty/RangeError
  const out = new Float32Array(n * 2);
  for (let b = 0; b < n; b++) {
    const s = Math.floor((b / n) * samples.length);
    const e = Math.max(s + 1, Math.floor(((b + 1) / n) * samples.length));
    let mn = samples[s], mx = samples[s];
    for (let i = s + 1; i < e; i++) { const v = samples[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
    out[b * 2] = mn; out[b * 2 + 1] = mx;
  }
  return out;
}

export function deriveClipAsset(bytes: Uint8Array, buckets = 1024): ClipAsset {
  const { samples, sampleRate } = decodeWav(bytes);
  return { durationSec: samples.length / sampleRate, peaks: computePeaks(samples, buckets) };
}
