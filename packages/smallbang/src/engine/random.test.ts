import { describe, it, expect } from "vitest";
import { eventRng } from "./random";

describe("eventRng", () => {
  it("returns a value in [0, 1)", () => {
    for (const [s, a, b, c] of [[1, 0, 0, 0], [7, 2, 5, 1], [99, 0, 3, 2]]) {
      const v = eventRng(s, a, b, c);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it("is deterministic for identical inputs", () => {
    expect(eventRng(1, 2, 3, 4)).toBe(eventRng(1, 2, 3, 4));
  });
  it("changes when the seed or any coordinate changes", () => {
    const base = eventRng(1, 2, 3, 4);
    expect(eventRng(2, 2, 3, 4)).not.toBe(base);
    expect(eventRng(1, 9, 3, 4)).not.toBe(base);
    expect(eventRng(1, 2, 9, 4)).not.toBe(base);
    expect(eventRng(1, 2, 3, 9)).not.toBe(base);
  });
});
