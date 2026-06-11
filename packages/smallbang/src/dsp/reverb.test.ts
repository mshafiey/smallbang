import { describe, it, expect } from "vitest";
import { Reverb } from "./reverb";

describe("Reverb", () => {
  it("outputs silence for a silent send", () => {
    const rev = new Reverb(44100);
    const send = new Float32Array(512);
    const L = new Float32Array(512);
    const R = new Float32Array(512);
    rev.processBlock(send, L, R, 0, 512);
    expect(L.every((v) => v === 0)).toBe(true);
    expect(R.every((v) => v === 0)).toBe(true);
  });

  it("produces non-zero output after an impulse", () => {
    const rev = new Reverb(44100);
    const N = 2048;
    const send = new Float32Array(N);
    send[0] = 1;
    const L = new Float32Array(N);
    const R = new Float32Array(N);
    rev.processBlock(send, L, R, 0, N);
    expect(L.some((v) => Math.abs(v) > 0)).toBe(true);
    expect(R.some((v) => Math.abs(v) > 0)).toBe(true);
  });

  it("L and R outputs differ (stereo spread)", () => {
    const rev = new Reverb(44100);
    const N = 2048;
    const send = new Float32Array(N);
    send[0] = 1;
    const L = new Float32Array(N);
    const R = new Float32Array(N);
    rev.processBlock(send, L, R, 0, N);
    // Due to different comb lengths, L and R should not be identical
    let identical = true;
    for (let i = 0; i < N; i++) if (L[i] !== R[i]) { identical = false; break; }
    expect(identical).toBe(false);
  });

  it("adds to existing output (does not zero buffers)", () => {
    // Use a very low sample rate so comb delays are only a few samples
    const rev = new Reverb(1000);
    const N = 128;
    const send = new Float32Array(N);
    send[0] = 1;
    const L = new Float32Array(N).fill(1);
    const R = new Float32Array(N).fill(1);
    rev.processBlock(send, L, R, 0, N);
    // At 1000 Hz, combs are ~25-31 samples; tail should appear within 128 samples
    const hasAddition = L.some((v) => v > 1);
    expect(hasAddition).toBe(true);
  });

  it("reset clears state so re-processing an impulse is identical", () => {
    const rev = new Reverb(44100);
    const N = 512;
    const send = () => { const s = new Float32Array(N); s[0] = 1; return s; };
    const run = () => {
      const L = new Float32Array(N);
      const R = new Float32Array(N);
      rev.processBlock(send(), L, R, 0, N);
      return L[100];
    };
    const first = run();
    rev.reset();
    const second = run();
    expect(second).toBeCloseTo(first, 10);
  });
});
