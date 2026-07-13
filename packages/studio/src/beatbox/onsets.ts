// packages/studio/src/beatbox/onsets.ts
export interface OnsetOpts { sensitivity?: number } // 0..1, higher = more sensitive (default 0.5)

// Time-domain energy-envelope onset detector. Per-frame RMS -> positive flux ->
// adaptive threshold (local mean + k*std). A frame is an onset when it is a local
// flux maximum above threshold and above a floor relative to the global peak; a
// min inter-onset gap collapses one percussive hit to a single onset. No FFT.
export function detectOnsets(samples: Float32Array, sampleRate: number, opts: OnsetOpts = {}): number[] {
  const frame = 512, hop = 256;
  const sens = opts.sensitivity ?? 0.5;
  const nFrames = Math.max(0, Math.floor((samples.length - frame) / hop) + 1);
  if (nFrames < 3) return [];
  const env = new Float32Array(nFrames);
  for (let i = 0; i < nFrames; i++) {
    let s = 0; const start = i * hop;
    for (let j = 0; j < frame; j++) { const v = samples[start + j]; s += v * v; }
    env[i] = Math.sqrt(s / frame);
  }
  const flux = new Float32Array(nFrames);
  let peak = 1e-9;
  for (let i = 1; i < nFrames; i++) { flux[i] = Math.max(0, env[i] - env[i - 1]); if (flux[i] > peak) peak = flux[i]; }
  const win = 21;
  const k = 1.0 + (1 - sens) * 2.5; // sensitive -> lower threshold
  const minGapSec = 0.06;
  const onsets: number[] = [];
  let lastSec = -Infinity;
  for (let i = 1; i < nFrames - 1; i++) {
    const lo = Math.max(0, i - win), hi = Math.min(nFrames, i + win + 1), n = hi - lo;
    let m = 0; for (let j = lo; j < hi; j++) m += flux[j]; m /= n;
    let v = 0; for (let j = lo; j < hi; j++) { const d = flux[j] - m; v += d * d; } v = Math.sqrt(v / n);
    const thr = m + k * v;
    if (flux[i] > thr && flux[i] >= flux[i - 1] && flux[i] >= flux[i + 1] && flux[i] > 0.1 * peak) {
      const t = (i * hop + frame / 2) / sampleRate;
      if (t - lastSec >= minGapSec) { onsets.push(t); lastSec = t; }
    }
  }
  return onsets;
}
