export type Lane = "kick" | "snare" | "hat";

// Classify a percussive hit from a ~50 ms window after the onset using two cheap
// one-pole lowpass energy ratios (no FFT): energy below ~180 Hz (kick body) and
// energy below ~2 kHz (mid presence). Boomy/low -> kick, mostly-high -> hat,
// broadband-with-body -> snare.
export function classifyHit(samples: Float32Array, sampleRate: number, onsetSec: number): Lane {
  const start = Math.max(0, Math.floor(onsetSec * sampleRate));
  const len = Math.min(Math.floor(0.05 * sampleRate), samples.length - start);
  if (len <= 1) return "snare";
  const coef = (fc: number): number => { const dt = 1 / sampleRate, rc = 1 / (2 * Math.PI * fc); return dt / (rc + dt); };
  const a1 = coef(180), a2 = coef(2000);
  let lp1 = 0, lp2 = 0, e1 = 0, e2 = 0, tot = 0;
  for (let i = 0; i < len; i++) {
    const x = samples[start + i];
    lp1 += a1 * (x - lp1);
    lp2 += a2 * (x - lp2);
    e1 += lp1 * lp1; e2 += lp2 * lp2; tot += x * x;
  }
  const lowRatio = tot > 0 ? e1 / tot : 0;      // share of energy below ~180 Hz
  const midLowRatio = tot > 0 ? e2 / tot : 0;   // share of energy below ~2 kHz
  if (lowRatio > 0.5) return "kick";
  if (midLowRatio < 0.4) return "hat";
  return "snare";
}
