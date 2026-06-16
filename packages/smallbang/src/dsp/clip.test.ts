import { describe, it, expect } from "vitest";
import { bakeClip, panGains } from "./clip";
import { encodeWav, dbToGain } from "../index";

function makeWav(n: number, rate: number): Uint8Array {
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = (i / n) * 0.5;
  return new Uint8Array(encodeWav(s, rate));
}

describe("bakeClip", () => {
  it("decodes, applies gain/pan, and computes the at-offset (beats)", () => {
    const wav = makeWav(8000, 8000); // 1 s
    const baked = bakeClip(wav, { gain: -6, pan: 0, atBeat: 2 } as any, 8000, 120);
    expect(baked.offset).toBe(8000); // 120 bpm → 0.5 s/beat → 2 beats = 1.0 s = 8000 samples
    const g = dbToGain(-6); const [pl, pr] = panGains(0);
    expect(baked.gainL).toBeCloseTo(g * pl, 6);
    expect(baked.gainR).toBeCloseTo(g * pr, 6);
    expect(baked.samples.length).toBe(8000);
    expect(baked.loop).toBe(false);
  });
  it("atSeconds wins over atBeat and loop flag passes through", () => {
    const wav = makeWav(800, 8000);
    const baked = bakeClip(wav, { gain: 0, pan: 0, atSeconds: 0.25, loop: true } as any, 8000, 120);
    expect(baked.offset).toBe(2000); // 0.25 s * 8000
    expect(baked.loop).toBe(true);
  });
  it("resamples to the target rate", () => {
    const wav = makeWav(8000, 8000);
    const baked = bakeClip(wav, { gain: 0, pan: 0 } as any, 16000, 120);
    expect(baked.samples.length).toBe(16000);
  });
});
