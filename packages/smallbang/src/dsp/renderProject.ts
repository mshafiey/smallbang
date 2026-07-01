import type { ProjectSpec, LayerSpec } from "../ir/types";
import type { RenderOptions } from "./render";
import { renderSongToSamples } from "./render";
import { parseTrack } from "../parser/parser";
import { dbToGain } from "../engine/db";
import { projectMasterSample } from "./limiter";
import { decodeWav } from "../engine/wav";
import { resampleLinear } from "../engine/resample";
import { panGains, trimPcm, bakeClip } from "./clip";
import { planLane, projectEndSamples } from "./placement";

export type ProjectResolver = (relativePath: string) => Promise<string | ArrayBuffer | Uint8Array | Float32Array>;

export async function renderProject(spec: ProjectSpec, resolve: ProjectResolver, opts: RenderOptions = {}): Promise<[Float32Array, Float32Array]> {
  const sampleRate = opts.sampleRate ?? 44100;
  type Body = { L: Float32Array; R: Float32Array };
  type Lane = { layer: LayerSpec; body: Body; bodyLen: number };
  const lanes: Lane[] = [];

  for (const layer of spec.layers) {
    if (layer.kind === "note") {
      const text = await resolve(layer.file);
      if (typeof text !== "string") throw new Error(`note layer "${layer.name}" resolver must return .track text`);
      const ir = parseTrack(text).ir;
      if (!ir) continue;
      const [L, R] = renderSongToSamples(ir, opts);
      lanes.push({ layer, body: { L, R }, bodyLen: L.length });
    } else {
      const raw = await resolve(layer.file);
      if (typeof raw === "string") throw new Error(`clip layer "${layer.name}" resolver returned text, expected audio`);
      let pcm: Float32Array;
      if (raw instanceof Float32Array) pcm = raw;
      else { const { samples, sampleRate: r } = decodeWav(raw); pcm = resampleLinear(samples, r, sampleRate); }
      // bodyLen for planning = the decoded body length (effectiveBodyLen handles per-placement trim).
      lanes.push({ layer, body: { L: pcm, R: pcm }, bodyLen: pcm.length });
    }
  }

  // The planner handles per-placement trim footprints internally (effectiveBodyLen).
  const laneBodies = lanes.map((l) => ({ placements: l.layer.placements, bodyLen: l.bodyLen }));
  const projectEnd = projectEndSamples(laneBodies, spec.bpm, sampleRate);

  type Placed = { L: Float32Array; R: Float32Array; gainL: number; gainR: number; offset: number };
  const placed: Placed[] = [];
  for (let i = 0; i < lanes.length; i++) {
    const { layer, body } = lanes[i];
    const plan = planLane(laneBodies[i], spec.bpm, sampleRate, projectEnd);
    for (const pp of plan) {
      if (pp.window <= 0) continue;
      if (layer.kind === "clip") {
        const baked = bakeClip(body.L, { placement: pp.placement, laneGain: layer.gain, lanePan: layer.pan, windowSamples: pp.window }, sampleRate, spec.bpm);
        placed.push({ L: baked.samples, R: baked.samples, gainL: baked.gainL, gainR: baked.gainR, offset: baked.offset });
      } else {
        const g = dbToGain((layer.gain ?? 0) + (pp.placement.gain ?? 0));
        const [pl, pr] = panGains(layer.pan ?? 0);
        const L = trimPcm(body.L, 0, pp.window);
        const R = trimPcm(body.R, 0, pp.window);
        placed.push({ L, R, gainL: g * pl, gainR: g * pr, offset: pp.offset });
      }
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
