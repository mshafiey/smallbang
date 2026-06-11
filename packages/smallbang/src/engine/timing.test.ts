import { describe, it, expect } from "vitest";
import { stepDuration, swingDelay } from "./timing";

describe("stepDuration", () => {
  it("120bpm / 16 steps = 0.125s per step", () => {
    expect(stepDuration(120, 16, 4)).toBeCloseTo(0.125, 6);
  });
  it("scales with bpm", () => {
    expect(stepDuration(60, 16, 4)).toBeCloseTo(0.25, 6);
  });
  it("uses beats-per-bar in the step duration", () => {
    // 120 bpm, 16 steps, 3 beats/bar -> (60/120*3)/16 = 0.09375 s
    expect(stepDuration(120, 16, 3)).toBeCloseTo(0.09375, 6);
  });
});

describe("swingDelay", () => {
  it("delays odd steps, not even ones", () => {
    expect(swingDelay(0, 0.125, 0.5)).toBe(0);
    expect(swingDelay(1, 0.125, 0.5)).toBeCloseTo(0.0625, 6);
  });
  it("is zero when swing is zero", () => {
    expect(swingDelay(1, 0.125, 0)).toBe(0);
  });
});
