import { describe, it, expect } from "vitest";
import { bakeClip, panGains } from "./clip";
import { encodeWav, dbToGain, parseProject, parseTrack, planLane, projectEndSamples, songLengthSamples } from "../index";
import { renderProject } from "./renderProject";
import { renderSongToSamples } from "./render";
import { projectMasterSample } from "./limiter";

function makeWav(n: number, rate: number): Uint8Array {
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = (i / n) * 0.5;
  return new Uint8Array(encodeWav(s, rate));
}

describe("bakeClip", () => {
  it("decodes, applies gain/pan, and computes the at-offset (beats)", () => {
    const wav = makeWav(8000, 8000); // 1 s
    const baked = bakeClip(wav, { placement: { atBeat: 2 }, laneGain: -6, lanePan: 0 }, 8000, 120);
    expect(baked.offset).toBe(8000); // 120 bpm → 0.5 s/beat → 2 beats = 1.0 s = 8000 samples
    const g = dbToGain(-6); const [pl, pr] = panGains(0);
    expect(baked.gainL).toBeCloseTo(g * pl, 6);
    expect(baked.gainR).toBeCloseTo(g * pr, 6);
    expect(baked.samples.length).toBe(8000);
  });
  it("atSeconds wins over atBeat", () => {
    const wav = makeWav(800, 8000);
    const baked = bakeClip(wav, { placement: { atSeconds: 0.25, loop: true }, laneGain: 0, lanePan: 0, windowSamples: 800 }, 8000, 120);
    expect(baked.offset).toBe(2000); // 0.25 s * 8000
  });
  it("resamples to the target rate", () => {
    const wav = makeWav(8000, 8000);
    const baked = bakeClip(wav, { placement: { atBeat: 0 }, laneGain: 0, lanePan: 0 }, 16000, 120);
    expect(baked.samples.length).toBe(16000);
  });
  it("loop fills the planned window (not just the trim window)", () => {
    const pcm = new Float32Array([1, 2, 3, 4]);              // 4-sample body
    const baked = bakeClip(pcm, { placement: { atBeat: 0, loop: true }, windowSamples: 10 }, 1000, 60);
    expect(Array.from(baked.samples)).toEqual([1, 2, 3, 4, 1, 2, 3, 4, 1, 2]);
  });
  it("loop with a window SHORTER than the body cuts at the window (loop-until-next)", () => {
    const pcm = new Float32Array([1, 2, 3, 4]);
    const baked = bakeClip(pcm, { placement: { atBeat: 0, loop: true }, windowSamples: 3 }, 1000, 60);
    expect(Array.from(baked.samples)).toEqual([1, 2, 3]);
  });
  it("non-loop windowSamples cuts the body (overlap-cut)", () => {
    const pcm = new Float32Array([1, 2, 3, 4]);
    const baked = bakeClip(pcm, { placement: { atBeat: 0 }, windowSamples: 2 }, 1000, 60);
    expect(Array.from(baked.samples)).toEqual([1, 2]);
  });
  it("per-placement gain stacks with lane gain", () => {
    const pcm = new Float32Array([1]);
    const baked = bakeClip(pcm, { placement: { atBeat: 0, gain: -6 }, laneGain: -6 }, 1000, 60);
    const expected = Math.pow(10, -12 / 20) * Math.SQRT1_2;  // -12dB total × center pan
    expect(baked.gainL).toBeCloseTo(expected, 6);
  });
  it("fade out applies to the looped window tail", () => {
    const pcm = new Float32Array([1, 1]);
    const baked = bakeClip(pcm, { placement: { atBeat: 0, loop: true, fade: { dir: "out", seconds: 0.004 } }, windowSamples: 8 }, 1000, 60);
    expect(baked.samples[7]).toBeLessThan(baked.samples[0]); // tail is faded
  });
});

it("live clip mix matches renderProject (first playthrough)", async () => {
  const src = new Float32Array(2000);
  for (let i = 0; i < src.length; i++) src[i] = Math.sin(i / 20) * 0.4;
  const wav = new Uint8Array(encodeWav(src, 44100));
  const aT = `bpm 120\nsteps 16\n[a]\nkick x...x...x...x...\narrange a\n`;
  const sb = `bpm 120\nlayer a = "a.track"\nlayer vox = clip "vox.wav" at 0 gain -3 pan 0.2\n`;
  const files: Record<string, string | Uint8Array> = { "a.track": aT, "vox.wav": wav };
  const { spec } = parseProject(sb);
  const [pL] = await renderProject(spec!, async (rel) => files[rel] as any);

  // manual: synth layer-a (gain 0 dB pan 0) + baked clip, summed on LEFT, then project master
  const ceiling = Math.pow(10, (spec!.master?.limitDb ?? -1) / 20);
  const [aL] = renderSongToSamples(parseTrack(aT).ir!);
  const aGainL = dbToGain(0) * panGains(0)[0];                 // layer a left-channel factor
  const baked = bakeClip(wav, { placement: { atBeat: 0 }, laneGain: -3, lanePan: 0.2, windowSamples: src.length }, 44100, 120);
  const n = Math.max(aL.length, baked.offset + baked.samples.length);
  const man = new Float32Array(n);
  for (let i = 0; i < aL.length; i++) man[i] += aL[i] * aGainL;
  for (let i = 0; i < baked.samples.length; i++) man[baked.offset + i] += baked.samples[i] * baked.gainL;
  for (let i = 0; i < n; i++) man[i] = projectMasterSample(man[i], ceiling);

  for (let i = 0; i < Math.min(40, n); i++) expect(pL[i]).toBeCloseTo(man[i], 5);
});

// Multi-placement oracle: the live mix (worklet math replicated sample-by-sample — per planned
// clip placement one slot read at the global position, note lane summed at its window) must equal
// renderProject over the note lane's musical length. Past that length the export keeps the synth
// release tail while a live window cuts it — the pre-existing, accepted live/export divergence.
it("live multi-placement mix matches renderProject (loop, overlap-cut, per-placement gain)", async () => {
  const body = new Float32Array(100);
  for (let i = 0; i < body.length; i++) body[i] = (i / body.length) * 0.8 - 0.4; // ramp
  const wav = new Uint8Array(encodeWav(body, 44100));
  const dT = `bpm 60\nsteps 4\nkick x...\n`;
  const sb = [
    `bpm 60`,
    `layer d = "d.track"`,
    `layer vox = clip "vox.wav"`,
    `  at 0 loop`,
    `  at 2`,
    `  at 3 gain -6`,
    `mix`,
    `  d gain 0dB pan 0`,
    `  vox gain -3dB pan 0.2`,
  ].join("\n") + "\n";
  const files: Record<string, string | Uint8Array> = { "d.track": dT, "vox.wav": wav };
  const { spec, errors } = parseProject(sb);
  expect(errors).toEqual([]);
  const [pL] = await renderProject(spec!, async (rel) => files[rel] as any);

  // LIVE: plan the clip lane against the shared project end, bake one slot per placement.
  const SR = 44100, BPM = 60;
  const ceiling = Math.pow(10, (spec!.master?.limitDb ?? -1) / 20);
  const ir = parseTrack(dT).ir!;
  const noteLen = songLengthSamples(ir, SR);
  const vox = spec!.layers[1];
  // Decode the lane body ONCE from the WAV bytes (a placement-less probe bake), exactly like the
  // webview does — comparing against the raw pre-encode floats would dodge 16-bit quantization.
  const decoded = bakeClip(wav, { placement: {} }, 44100, 60).samples;
  const lane = { placements: vox.placements, bodyLen: decoded.length };
  const projectEnd = projectEndSamples([{ placements: spec!.layers[0].placements, bodyLen: noteLen }, lane], BPM, SR);
  const [nL] = renderSongToSamples(ir);
  const nGainL = dbToGain(0) * panGains(0)[0];
  const n = Math.min(noteLen, pL.length);
  const man = new Float32Array(n);
  for (let i = 0; i < Math.min(n, nL.length); i++) man[i] += nL[i] * nGainL;
  for (const pp of planLane(lane, BPM, SR, projectEnd)) {
    if (pp.window <= 0) continue;
    const baked = bakeClip(decoded, { placement: pp.placement, laneGain: vox.gain, lanePan: vox.pan, windowSamples: pp.window }, SR, BPM);
    for (let i = 0; i < baked.samples.length && baked.offset + i < n; i++) man[baked.offset + i] += baked.samples[i] * baked.gainL;
  }
  for (let i = 0; i < n; i++) man[i] = projectMasterSample(man[i], ceiling);

  // The loop placement fills beats 0..2, the one-shots land at beats 2 and 3 (the -6 dB one at 3).
  // Spot-check the structure, then assert per-sample equality across the whole compared range.
  expect(planLane(lane, BPM, SR, projectEnd).map((p) => [p.offset, p.window])).toEqual([
    [0, 2 * SR], [2 * SR, 100], [3 * SR, 100],
  ]);
  for (let i = 0; i < n; i++) {
    if (Math.abs(pL[i] - man[i]) > 1e-6) expect.fail(`live/export diverge at sample ${i}: export=${pL[i]} live=${man[i]}`);
  }
  expect(n).toBeGreaterThan(3 * SR); // the compared range actually covers all three placements
});
