import type { ProjectSpec } from "../ir/types";
import type { RenderOptions } from "./render";
import { renderSongToSamples } from "./render";
import { parseTrack } from "../parser/parser";
import { dbToGain } from "../engine/db";
import { projectMasterSample } from "./limiter";
import { decodeWav } from "../engine/wav";
import { resampleLinear } from "../engine/resample";
import { TempoMap } from "../engine/tempoMap";
import { panGains, trimPcm, loopPcm, fadePcm } from "./clip";

export type ProjectResolver = (relativePath: string) => Promise<string | ArrayBuffer | Uint8Array | Float32Array>;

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
      const p0 = layer.placements[0];   // Task 3 replaces this with full multi-placement placing
      // Apply (in order) trim → loop → fade as pure transforms before placement.
      if (p0.trim) {
        const startSample = map.beatToSample(p0.trim.startBeat, sampleRate);
        const endSample = map.beatToSample(p0.trim.endBeat, sampleRate);
        const windowLen = endSample - startSample;
        pcm = trimPcm(pcm, startSample, endSample);
        // loop fills the trim window by repeating the trimmed region (no-op without trim).
        if (p0.loop) pcm = loopPcm(pcm, windowLen);
      }
      if (p0.fade) pcm = fadePcm(pcm, p0.fade.dir, p0.fade.seconds, sampleRate);
      const offset = p0.atSeconds != null ? Math.round(p0.atSeconds * sampleRate) : map.beatToSample(p0.atBeat ?? 0, sampleRate);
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
    outL[i] = projectMasterSample(outL[i], ceiling);
    outR[i] = projectMasterSample(outR[i], ceiling);
  }
  return [outL, outR];
}
