import { describe, it, expect } from "vitest";
import { softLimit, applyMaster, OUTPUT_TRIM, projectMasterSample } from "./limiter";

describe("softLimit", () => {
  it("is identity below the threshold", () => {
    expect(softLimit(0)).toBe(0);
    expect(softLimit(0.5)).toBeCloseTo(0.5, 6);
    expect(softLimit(0.8)).toBeCloseTo(0.8, 6);
    expect(softLimit(-0.5)).toBeCloseTo(-0.5, 6);
  });

  it("keeps large inputs inside (-1, 1) and is odd-symmetric", () => {
    expect(softLimit(5)).toBeGreaterThan(0.8);
    expect(softLimit(5)).toBeLessThan(1);
    expect(softLimit(-5)).toBeCloseTo(-softLimit(5), 6);
  });

  it("is continuous at the threshold and monotonic above it", () => {
    expect(softLimit(0.8001)).toBeCloseTo(0.8, 3);
    expect(softLimit(2)).toBeGreaterThan(softLimit(1.2));
  });
});

describe("applyMaster", () => {
  it("applies the output trim below the limiter knee (linear region)", () => {
    // 0.5 * OUTPUT_TRIM stays below THRESHOLD (0.8), so the limiter is identity here.
    expect(applyMaster(0.5, 1)).toBeCloseTo(0.5 * OUTPUT_TRIM, 6);
  });

  it("is quieter than the untrimmed signal", () => {
    expect(applyMaster(0.5, 1)).toBeLessThan(0.5);
    expect(OUTPUT_TRIM).toBeGreaterThan(0);
    expect(OUTPUT_TRIM).toBeLessThan(1);
  });

  it("still soft-limits loud input within (-1, 1)", () => {
    expect(Math.abs(applyMaster(100, 4))).toBeLessThan(1);
    expect(applyMaster(-100, 4)).toBeCloseTo(-applyMaster(100, 4), 6);
  });
});

describe("projectMasterSample", () => {
  it("matches renderProject's final stage: soft-limit then scale to ceiling, clamped", () => {
    const ceiling = Math.pow(10, -1 / 20); // -1 dBFS
    for (const x of [0, 0.1, 0.5, 0.9, 1.5, -1.2]) {
      const expected = Math.max(-ceiling, Math.min(ceiling, softLimit(x) * ceiling));
      expect(projectMasterSample(x, ceiling)).toBeCloseTo(expected, 12);
    }
  });
  it("never exceeds the ceiling", () => {
    const ceiling = 0.5;
    expect(Math.abs(projectMasterSample(99, ceiling))).toBeLessThanOrEqual(ceiling);
  });
});
