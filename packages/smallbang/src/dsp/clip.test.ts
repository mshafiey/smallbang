import { describe, it, expect } from "vitest";
import { bakeClip, panGains } from "./clip";
import { encodeWav, dbToGain, parseProject, parseTrack } from "../index";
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
