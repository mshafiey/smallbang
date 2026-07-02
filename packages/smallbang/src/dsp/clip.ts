import { decodeWav } from "../engine/wav";
import { resampleLinear } from "../engine/resample";
import { TempoMap } from "../engine/tempoMap";
import { dbToGain } from "../engine/db";
import type { Placement } from "../ir/types";
import { placementOffset } from "./placement";

// Equal-power pan (matches the private panGains in voices.ts): pan -1..+1 → [L,R].
export function panGains(pan: number): [number, number] {
  const p = Math.max(-1, Math.min(1, pan));
  const a = (p + 1) * (Math.PI / 4);
  return [Math.cos(a), Math.sin(a)];
}

// Slice the clip to the sample window [start, end) (end clamped to the clip length), returning ONLY
// the kept window as a shorter buffer — no original-length padding. This makes the trimmed length the
// true placement footprint (samples past the window are simply absent), and lets a subsequent
// loopPcm fill a longer target window by repeating the (now shorter) trimmed clip.
// Pure: returns a fresh Float32Array; the input is untouched.
export function trimPcm(pcm: Float32Array, startSample: number, endSample: number): Float32Array {
  const s = Math.max(0, Math.min(pcm.length, startSample));
  const e = Math.max(s, Math.min(pcm.length, endSample));
  const out = new Float32Array(e - s);
  for (let i = s; i < e; i++) out[i - s] = pcm[i];
  return out;
}

// Loop semantics: repeat the (already-trimmed) clip end-to-end to fill `targetLen` samples.
// Used to fill a planned window for loop placements.
export function loopPcm(pcm: Float32Array, targetLen: number): Float32Array {
  if (pcm.length === 0 || targetLen <= pcm.length) return pcm;
  const out = new Float32Array(targetLen);
  for (let i = 0; i < targetLen; i++) out[i] = pcm[i % pcm.length];
  return out;
}

// Linear fade ramp over `seconds` (samples = seconds*sampleRate), at the start for "in" and at the
// end for "out". Pure: returns a fresh Float32Array; the input is untouched.
export function fadePcm(pcm: Float32Array, dir: "in" | "out", seconds: number, sampleRate: number): Float32Array {
  const n = Math.min(pcm.length, Math.round(seconds * sampleRate));
  const out = pcm.slice();
  if (n <= 0) return out;
  for (let i = 0; i < n; i++) {
    const g = i / n; // 0 → 1 ramp
    if (dir === "in") out[i] *= g;
    else out[out.length - n + i] *= 1 - g;
  }
  return out;
}

// BakedClip: loop is now pre-baked into the window — no loop flag exposed.
export interface BakedClip { samples: Float32Array; offset: number; gainL: number; gainR: number }

export interface BakeParams {
  placement: Placement;        // at/trim/fade/loop (+ per-placement gain)
  laneGain?: number;           // dB (layer.gain)
  lanePan?: number;            // -1..1 (layer.pan)
  windowSamples?: number;      // planned window; REQUIRED when placement.loop is set
}

// Bake pipeline:
//   decode/resample → trim → loop?(fill windowSamples) | non-loop?(overlap-cut to windowSamples)
//   → fade → offset (placementOffset) → gain = dbToGain(laneGain+placement.gain), [pl,pr] = panGains(lanePan)
export function bakeClip(
  raw: ArrayBuffer | Uint8Array | Float32Array,
  params: BakeParams,
  sampleRate: number,
  bpm: number,
): BakedClip {
  let pcm: Float32Array;
  if (raw instanceof Float32Array) pcm = raw;
  else { const { samples, sampleRate: r } = decodeWav(raw); pcm = resampleLinear(samples, r, sampleRate); }

  const { placement, laneGain, lanePan, windowSamples } = params;

  // 1. trim: slice to the placement's trim window
  if (placement.trim) {
    const map = new TempoMap(bpm, []);
    const startSample = map.beatToSample(placement.trim.startBeat, sampleRate);
    const endSample = map.beatToSample(placement.trim.endBeat, sampleRate);
    pcm = trimPcm(pcm, startSample, endSample);
  }

  // 2. fit the planned window exactly: loop placements first extend by repetition, then BOTH
  //    kinds cut at the window (a loop whose body outlasts the gap to the next placement is
  //    cut just like an overlapping one-shot — loop-until-next).
  if (windowSamples != null) {
    if (placement.loop) pcm = loopPcm(pcm, windowSamples);
    pcm = trimPcm(pcm, 0, windowSamples);
  }

  // 3. fade (applies to the final window, so fade-out shapes the loop tail)
  if (placement.fade) pcm = fadePcm(pcm, placement.fade.dir, placement.fade.seconds, sampleRate);

  // 4. placement offset
  const offset = placementOffset(placement, bpm, sampleRate);

  // 5. gain (lane + per-placement) and pan
  const g = dbToGain((laneGain ?? 0) + (placement.gain ?? 0));
  const [pl, pr] = panGains(lanePan ?? 0);

  return { samples: pcm, offset, gainL: g * pl, gainR: g * pr };
}
