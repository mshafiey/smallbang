import { describe, it, expect } from "vitest";
import { dbToGain } from "./db";
describe("dbToGain", () => {
  it("0 dB is unity", () => { expect(dbToGain(0)).toBeCloseTo(1, 9); });
  it("-6 dB is ~0.501", () => { expect(dbToGain(-6)).toBeCloseTo(0.5012, 3); });
  it("-Infinity-ish very negative dB is ~0", () => { expect(dbToGain(-120)).toBeLessThan(1e-5); });
});
