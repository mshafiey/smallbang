import { describe, it, expect } from "vitest";
import { resampleLinear } from "./resample";
describe("resampleLinear", () => {
  it("returns input unchanged when rates match", () => {
    const x = new Float32Array([0, 1, 0, -1]);
    expect(Array.from(resampleLinear(x, 44100, 44100))).toEqual([0, 1, 0, -1]);
  });
  it("halving the rate doubles the length (approx)", () => {
    const x = new Float32Array([0, 1, 0, 1, 0, 1]);
    const out = resampleLinear(x, 22050, 44100);
    expect(out.length).toBe(12);
  });
});
