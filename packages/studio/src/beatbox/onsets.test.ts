// packages/studio/src/beatbox/onsets.test.ts
import { describe, it, expect } from "vitest";
import { detectOnsets } from "./onsets";

const SR = 44100;
// A short percussive "blip": fast attack, exponential decay.
function blip(freq: number, secs = 0.08): Float32Array {
  const n = Math.floor(SR * secs);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = Math.sin((2 * Math.PI * freq * i) / SR) * Math.exp(-i / (SR * 0.02));
  return b;
}
function place(buf: Float32Array, tSec: number, sig: Float32Array): void {
  const start = Math.floor(tSec * SR);
  for (let i = 0; i < sig.length && start + i < buf.length; i++) buf[start + i] += sig[i];
}

describe("detectOnsets", () => {
  it("finds one onset per percussive hit at roughly the right time", () => {
    const buf = new Float32Array(SR * 2); // 2 s of silence
    const times = [0.1, 0.6, 1.1, 1.6];
    for (const t of times) place(buf, t, blip(200));
    const on = detectOnsets(buf, SR);
    expect(on.length).toBe(4);
    on.forEach((t, i) => expect(Math.abs(t - times[i])).toBeLessThan(0.03));
  });
  it("does not fire twice for a single hit (min-gap debounce)", () => {
    const buf = new Float32Array(SR); // 1 s
    place(buf, 0.2, blip(120, 0.15));
    expect(detectOnsets(buf, SR).length).toBe(1);
  });
  it("returns nothing for silence", () => {
    expect(detectOnsets(new Float32Array(SR), SR)).toEqual([]);
  });
});
