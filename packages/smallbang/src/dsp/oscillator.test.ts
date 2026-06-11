import { describe, it, expect } from "vitest";
import { makeOscillator } from "./oscillator";
import type { Wave } from "../ir/types";

const SR = 44100;

function render(wave: Wave, freq: number, n: number): Float32Array {
  const osc = makeOscillator(wave, SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = osc.next(freq);
  return out;
}

function zeroCrossings(buf: Float32Array): number {
  let c = 0;
  for (let i = 1; i < buf.length; i++) if (buf[i - 1] < 0 && buf[i] >= 0) c++;
  return c;
}

describe("makeOscillator", () => {
  it("produces a sine at the requested frequency (~1 up-crossing per cycle)", () => {
    const buf = render("sine", 100, SR); // 1 second, 100 Hz -> ~100 up-crossings
    expect(zeroCrossings(buf)).toBeGreaterThanOrEqual(98);
    expect(zeroCrossings(buf)).toBeLessThanOrEqual(101);
  });

  it("keeps every waveform bounded and finite", () => {
    for (const w of ["sine", "square", "sawtooth", "triangle"] as Wave[]) {
      const buf = render(w, 220, SR);
      for (const s of buf) {
        expect(Number.isFinite(s)).toBe(true);
        expect(Math.abs(s)).toBeLessThanOrEqual(1.01);
      }
    }
  });
});
