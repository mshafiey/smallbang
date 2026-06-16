import { decodeWav } from "../engine/wav";
import { resampleLinear } from "../engine/resample";
import { TempoMap } from "../engine/tempoMap";
import { dbToGain } from "../engine/db";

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
// Used only when a `trim` window is present (its length is the target). Without trim there is no
// target window for a single placement, so loop is a no-op (handled by the caller).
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

export interface BakedClip {
  samples: Float32Array;
  offset: number;
  gainL: number;
  gainR: number;
  loop: boolean;
}

export interface ClipParams {
  atBeat?: number;
  atSeconds?: number;
  gain?: number;
  pan?: number;
  trim?: { startBeat: number; endBeat: number };
  fade?: { dir: "in" | "out"; seconds: number };
  loop?: boolean;
}

// Decode (if bytes) → resample to `sampleRate` → trim → loop(into trim window) → fade, then compute
// the placement offset (atSeconds wins, else atBeat via the project bpm) and stereo gains. Mirrors
// renderProject's clip pipeline exactly so live == export.
export function bakeClip(
  raw: ArrayBuffer | Uint8Array | Float32Array,
  layer: ClipParams,
  sampleRate: number,
  bpm: number,
): BakedClip {
  let pcm: Float32Array;
  if (raw instanceof Float32Array) pcm = raw;
  else { const { samples, sampleRate: r } = decodeWav(raw); pcm = resampleLinear(samples, r, sampleRate); }
  const map = new TempoMap(bpm, []);
  if (layer.trim) {
    const startSample = map.beatToSample(layer.trim.startBeat, sampleRate);
    const endSample = map.beatToSample(layer.trim.endBeat, sampleRate);
    const windowLen = endSample - startSample;
    pcm = trimPcm(pcm, startSample, endSample);
    if (layer.loop) pcm = loopPcm(pcm, windowLen);
  }
  if (layer.fade) pcm = fadePcm(pcm, layer.fade.dir, layer.fade.seconds, sampleRate);
  const offset = layer.atSeconds != null
    ? Math.round(layer.atSeconds * sampleRate)
    : map.beatToSample(layer.atBeat ?? 0, sampleRate);
  const g = dbToGain(layer.gain ?? 0);
  const [pl, pr] = panGains(layer.pan ?? 0);
  return { samples: pcm, offset, gainL: g * pl, gainR: g * pr, loop: layer.loop ?? false };
}
