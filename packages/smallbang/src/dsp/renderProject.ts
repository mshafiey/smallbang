import type { ProjectSpec } from "../ir/types";
import type { RenderOptions } from "./render";
import { renderSongToSamples } from "./render";
import { parseTrack } from "../parser/parser";
import { dbToGain } from "../engine/db";
import { softLimit } from "./limiter";
import { decodeWav } from "../engine/wav";
import { resampleLinear } from "../engine/resample";
import { TempoMap } from "../engine/tempoMap";

export type ProjectResolver = (relativePath: string) => Promise<string | ArrayBuffer | Uint8Array | Float32Array>;

// Equal-power pan (matches the private panGains in voices.ts): pan -1..+1 → [L,R].
function panGains(pan: number): [number, number] {
  const p = Math.max(-1, Math.min(1, pan));
  const a = (p + 1) * (Math.PI / 4);
  return [Math.cos(a), Math.sin(a)];
}

// Slice the clip to the sample window [start, end) (end clamped to the clip length), returning ONLY
// the kept window as a shorter buffer — no original-length padding. This makes the trimmed length the
// true placement footprint (samples past the window are simply absent), and lets a subsequent
// loopPcm fill a longer target window by repeating the (now shorter) trimmed clip.
// Pure: returns a fresh Float32Array; the input is untouched.
function trimPcm(pcm: Float32Array, startSample: number, endSample: number): Float32Array {
  const s = Math.max(0, Math.min(pcm.length, startSample));
  const e = Math.max(s, Math.min(pcm.length, endSample));
  const out = new Float32Array(e - s);
  for (let i = s; i < e; i++) out[i - s] = pcm[i];
  return out;
}

// Loop semantics: repeat the (already-trimmed) clip end-to-end to fill `targetLen` samples.
// Used only when a `trim` window is present (its length is the target). Without trim there is no
// target window for a single placement, so loop is a no-op (handled by the caller).
function loopPcm(pcm: Float32Array, targetLen: number): Float32Array {
  if (pcm.length === 0 || targetLen <= pcm.length) return pcm;
  const out = new Float32Array(targetLen);
  for (let i = 0; i < targetLen; i++) out[i] = pcm[i % pcm.length];
  return out;
}

// Linear fade ramp over `seconds` (samples = seconds*sampleRate), at the start for "in" and at the
// end for "out". Pure: returns a fresh Float32Array; the input is untouched.
function fadePcm(pcm: Float32Array, dir: "in" | "out", seconds: number, sampleRate: number): Float32Array {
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

export async function renderProject(spec: ProjectSpec, resolve: ProjectResolver, opts: RenderOptions = {}): Promise<[Float32Array, Float32Array]> {
  const sampleRate = opts.sampleRate ?? 44100;
  const map = new TempoMap(spec.bpm, []);
  type Placed = { L: Float32Array; R: Float32Array; gainL: number; gainR: number; offset: number };
  const placed: Placed[] = [];

  for (const layer of spec.layers) {
    if (layer.kind === "note") {
      const text = await resolve(layer.file);
      if (typeof text !== "string") throw new Error(`note layer "${layer.name}" resolver must return .track text`);
      const ir = parseTrack(text).ir;
      if (!ir) continue;
      const [L, R] = renderSongToSamples(ir, opts);
      const g = dbToGain(layer.gain ?? 0);
      const [pl, pr] = panGains(layer.pan ?? 0);
      placed.push({ L, R, gainL: g * pl, gainR: g * pr, offset: 0 });
    } else if (layer.kind === "clip") {
      const raw = await resolve(layer.file);
      let pcm: Float32Array;
      if (raw instanceof Float32Array) pcm = raw;
      else if (typeof raw === "string") throw new Error(`clip layer "${layer.name}" resolver returned text, expected audio`);
      else { const { samples, sampleRate: r } = decodeWav(raw); pcm = resampleLinear(samples, r, sampleRate); }
      // Apply (in order) trim → loop → fade as pure transforms before placement.
      if (layer.trim) {
        const startSample = map.beatToSample(layer.trim.startBeat, sampleRate);
        const endSample = map.beatToSample(layer.trim.endBeat, sampleRate);
        const windowLen = endSample - startSample;
        pcm = trimPcm(pcm, startSample, endSample);
        // loop fills the trim window by repeating the trimmed region (no-op without trim).
        if (layer.loop) pcm = loopPcm(pcm, windowLen);
      }
      if (layer.fade) pcm = fadePcm(pcm, layer.fade.dir, layer.fade.seconds, sampleRate);
      const offset = layer.atSeconds != null ? Math.round(layer.atSeconds * sampleRate) : map.beatToSample(layer.atBeat ?? 0, sampleRate);
      const g = dbToGain(layer.gain ?? 0);
      const [pl, pr] = panGains(layer.pan ?? 0);
      placed.push({ L: pcm, R: pcm, gainL: g * pl, gainR: g * pr, offset });
    }
  }

  const totalLen = placed.reduce((m, p) => Math.max(m, p.offset + p.L.length), 1);
  const outL = new Float32Array(totalLen);
  const outR = new Float32Array(totalLen);
  for (const p of placed) {
    for (let i = 0; i < p.L.length; i++) {
      outL[p.offset + i] += p.L[i] * p.gainL;
      outR[p.offset + i] += p.R[i] * p.gainR;
    }
  }
  // Master stage: soft-limit the sum to ±1, then scale to the dB ceiling (default -1 dBFS). We use
  // softLimit directly (NOT applyMaster) here because note layers already had applyMaster — and thus
  // OUTPUT_TRIM — applied inside renderSongToSamples; reapplying it would trim note layers a second
  // time (~3 dB) while clip layers got it once, so levels would mismatch. softLimit asymptotes
  // strictly inside ±1, so post-scale peaks stay below the ceiling; a hard clamp to ±ceiling
  // backstops the guarantee regardless of how hot the sum is.
  const ceiling = Math.pow(10, (spec.master?.limitDb ?? -1) / 20);
  for (let i = 0; i < totalLen; i++) {
    outL[i] = Math.max(-ceiling, Math.min(ceiling, softLimit(outL[i]) * ceiling));
    outR[i] = Math.max(-ceiling, Math.min(ceiling, softLimit(outR[i]) * ceiling));
  }
  return [outL, outR];
}
