import { describe, it, expect } from "vitest";
import { makeBiquad } from "./biquad";

const SR = 44100;

describe("makeBiquad", () => {
  it("is stable and finite for a noisy input (lowpass)", () => {
    const f = makeBiquad("lowpass", 1000, 1, SR);
    let bounded = true;
    for (let i = 0; i < SR; i++) {
      const y = f.process(Math.random() * 2 - 1);
      if (!Number.isFinite(y) || Math.abs(y) > 100) bounded = false;
    }
    expect(bounded).toBe(true);
  });

  it("attenuates a tone far above the lowpass cutoff more than one below it", () => {
    const tone = (freq: number) => {
      const f = makeBiquad("lowpass", 1000, 1, SR);
      let peak = 0;
      for (let i = 0; i < SR; i++) {
        const y = f.process(Math.sin((2 * Math.PI * freq * i) / SR));
        const a = Math.abs(y);
        if (i > SR / 2 && a > peak) peak = a; // settle, then measure
      }
      return peak;
    };
    expect(tone(8000)).toBeLessThan(tone(200) * 0.5);
  });
});
