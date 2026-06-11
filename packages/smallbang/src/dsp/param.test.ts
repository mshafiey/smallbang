import { describe, it, expect } from "vitest";
import { ParamCurve } from "./param";

describe("ParamCurve", () => {
  it("holds a set value until the next event", () => {
    const c = new ParamCurve().setValueAtTime(2, 0).setValueAtTime(5, 1);
    expect(c.valueAt(0)).toBeCloseTo(2, 6);
    expect(c.valueAt(0.5)).toBeCloseTo(2, 6); // set is a step, not a ramp
    expect(c.valueAt(1)).toBeCloseTo(5, 6);
    expect(c.valueAt(2)).toBeCloseTo(5, 6); // holds after last event
  });

  it("interpolates a linear ramp", () => {
    const c = new ParamCurve().setValueAtTime(0, 0).linearRampToValueAtTime(10, 1);
    expect(c.valueAt(0)).toBeCloseTo(0, 6);
    expect(c.valueAt(0.25)).toBeCloseTo(2.5, 6);
    expect(c.valueAt(1)).toBeCloseTo(10, 6);
  });

  it("interpolates an exponential ramp", () => {
    const c = new ParamCurve().setValueAtTime(1, 0).exponentialRampToValueAtTime(100, 1);
    expect(c.valueAt(0.5)).toBeCloseTo(10, 4); // 1 * (100/1)^0.5
    expect(c.valueAt(1)).toBeCloseTo(100, 4);
  });

  it("returns the initial value before the first event", () => {
    const c = new ParamCurve(7);
    expect(c.valueAt(0)).toBeCloseTo(7, 6);
    expect(c.valueAt(99)).toBeCloseTo(7, 6);
  });
});
