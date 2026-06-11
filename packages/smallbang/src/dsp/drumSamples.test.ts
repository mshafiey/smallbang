import { describe, it, expect } from "vitest";
import { generateDrums } from "./drumSamples";

describe("generateDrums", () => {
  it("produces the four named drums, non-silent, at expected lengths", () => {
    const drums = generateDrums(44100);
    for (const name of ["808kick", "808snare", "808hat", "808clap"]) {
      const buf = drums[name];
      expect(buf).toBeInstanceOf(Float32Array);
      let peak = 0;
      for (const s of buf) peak = Math.max(peak, Math.abs(s));
      expect(peak).toBeGreaterThan(0.05); // non-silent
    }
    expect(drums["808kick"].length).toBe(Math.floor(44100 * 0.35));
    expect(drums["808hat"].length).toBe(Math.floor(44100 * 0.05));
  });

  it("is deterministic", () => {
    const a = generateDrums(44100)["808snare"];
    const b = generateDrums(44100)["808snare"];
    expect(Array.from(a)).toEqual(Array.from(b));
  });
});
