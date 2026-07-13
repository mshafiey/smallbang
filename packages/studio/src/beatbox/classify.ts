export type Lane = "kick" | "snare" | "hat";

// Two one-pole band-energy ratios for one hit's ~50 ms window: sub-bass share (<200 Hz) and
// brightness (share ABOVE 2 kHz). No FFT.
interface HitFeat { bass: number; bright: number }
function feat(samples: Float32Array, sampleRate: number, onsetSec: number): HitFeat {
  const start = Math.max(0, Math.floor(onsetSec * sampleRate));
  const len = Math.min(Math.floor(0.05 * sampleRate), samples.length - start);
  if (len <= 1) return { bass: 0, bright: 0 };
  const coef = (fc: number): number => { const dt = 1 / sampleRate, rc = 1 / (2 * Math.PI * fc); return dt / (rc + dt); };
  const aB = coef(200), aH = coef(2000);
  let lpB = 0, lpH = 0, eB = 0, eH = 0, tot = 0;
  for (let i = 0; i < len; i++) {
    const x = samples[start + i];
    lpB += aB * (x - lpB); lpH += aH * (x - lpH);
    eB += lpB * lpB; eH += lpH * lpH; tot += x * x;
  }
  const belowH = tot > 0 ? eH / tot : 0;                     // energy below 2 kHz
  return { bass: tot > 0 ? eB / tot : 0, bright: 1 - belowH }; // bright = energy above 2 kHz
}

// Adaptive per-take classification. Real voice/beatbox rarely has true sub-bass and its absolute
// spectral balance varies wildly by mic/voice/room, so fixed thresholds mislabel everything (they
// did — every real hit fell to "snare"). Instead separate kick/snare/hat by RELATIVE brightness
// within the take: darkest hits -> kick, brightest -> hat, middle -> snare. A genuinely sub-bass
// hit (bass > 0.45, e.g. a real kick sample) is always a kick; a spectrally-uniform take (no real
// variation to split on) collapses to snare rather than inventing three lanes.
export function classifyHits(samples: Float32Array, sampleRate: number, onsets: number[]): Lane[] {
  const feats = onsets.map((t) => feat(samples, sampleRate, t));
  let lo = Infinity, hi = -Infinity;
  for (const f of feats) { if (f.bright < lo) lo = f.bright; if (f.bright > hi) hi = f.bright; }
  const range = hi - lo;
  const loCut = lo + range * 0.34, hiCut = lo + range * 0.67;
  return feats.map((f) => {
    if (f.bass > 0.45) return "kick";        // genuine sub-bass is always a kick
    if (range < 0.06) return "snare";        // uniform take -> neutral, don't fabricate lanes
    if (f.bright <= loCut) return "kick";
    if (f.bright >= hiCut) return "hat";
    return "snare";
  });
}
