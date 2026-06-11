import { describe, it, expect } from "vitest";
import { makeNoiseBuffer } from "./noise";

describe("makeNoiseBuffer", () => {
  it("is deterministic for a given seed", () => {
    const a = makeNoiseBuffer(1000, 1);
    const b = makeNoiseBuffer(1000, 1);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it("differs for a different seed and stays in [-1, 1)", () => {
    const a = makeNoiseBuffer(1000, 1);
    const c = makeNoiseBuffer(1000, 2);
    expect(Array.from(a)).not.toEqual(Array.from(c));
    for (const s of a) {
      expect(s).toBeGreaterThanOrEqual(-1);
      expect(s).toBeLessThan(1);
    }
  });
});
