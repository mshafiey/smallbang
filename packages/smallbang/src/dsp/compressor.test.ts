import { describe, it, expect } from "vitest";
import { Compressor } from "./compressor";

const SR = 44100;

function peak(x: Float32Array): number {
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  return m;
}
function rms(x: Float32Array): number {
  let s = 0;
  for (const v of x) s += v * v;
  return Math.sqrt(s / x.length);
}
function sineBurst(amp: number, freq: number, n: number): [Float32Array, Float32Array] {
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = amp * Math.sin((2 * Math.PI * freq * i) / SR);
    L[i] = v;
    R[i] = v;
  }
  return [L, R];
}

describe("Compressor", () => {
  it("c=0 is a byte-identical bypass", () => {
    const [L, R] = sineBurst(1.2, 220, 4096);
    const L0 = Float32Array.from(L);
    const R0 = Float32Array.from(R);
    const comp = new Compressor(SR, 0);
    expect(comp.bypass).toBe(true);
    comp.processBlock(L, R, 0, L.length);
    expect(Array.from(L)).toEqual(Array.from(L0));
    expect(Array.from(R)).toEqual(Array.from(R0));
  });

  it("c=1 pulls a loud sustained tone's peak down toward the threshold (gain reduction)", () => {
    // A steady loud 220 Hz sine at 1.2 amplitude. threshold = 1 − 0.6·1 = 0.4; the settled output
    // peak should land below the input peak and above the threshold (4:1 above the knee).
    const n = 8192;
    const [L, R] = sineBurst(1.2, 220, n);
    const inPeak = peak(L);
    const inTail = L.subarray(Math.floor(0.02 * SR));
    const inTailRms = rms(inTail);
    const comp = new Compressor(SR, 1);
    expect(comp.bypass).toBe(false);
    comp.processBlock(L, R, 0, n);
    const tail = L.subarray(Math.floor(0.02 * SR)); // after the 5 ms attack settles
    expect(peak(tail)).toBeLessThan(inPeak * 0.7); // loud tone pulled well down (input 1.2)
    expect(peak(tail)).toBeGreaterThan(0.4);       // but not below the 0.4 threshold (4:1)
    expect(rms(tail)).toBeLessThan(inTailRms);     // overall gain reduction
  });

  it("leaves a quiet signal (below threshold) essentially untouched", () => {
    const n = 4096;
    const [L, R] = sineBurst(0.2, 220, n); // peak 0.2 < threshold 0.4 at c=1
    const inPeak = peak(L);
    const comp = new Compressor(SR, 1);
    comp.processBlock(L, R, 0, n);
    expect(peak(L)).toBeCloseTo(inPeak, 3);
  });

  it("state persists across blocks (per-block == whole-buffer)", () => {
    const n = 8192;
    const [La, Ra] = sineBurst(1.2, 220, n);
    const [Lb, Rb] = sineBurst(1.2, 220, n);
    new Compressor(SR, 0.8).processBlock(La, Ra, 0, n);
    const comp = new Compressor(SR, 0.8);
    for (let off = 0; off < n; off += 128) comp.processBlock(Lb, Rb, off, 128);
    expect(Array.from(Lb)).toEqual(Array.from(La));
  });
});
