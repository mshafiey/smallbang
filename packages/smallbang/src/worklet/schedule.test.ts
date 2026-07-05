import { describe, it, expect } from "vitest";
import { activeWindow, seekSeat, clampProjectPos } from "./schedule";

describe("activeWindow", () => {
  const w = [{ start: 100, end: 200 }, { start: 300, end: 350 }];
  it("finds the containing window", () => {
    expect(activeWindow(w, 100)).toBe(0);
    expect(activeWindow(w, 199)).toBe(0);
    expect(activeWindow(w, 300)).toBe(1);
  });
  it("-1 outside all windows (before, between, after, at end-exclusive)", () => {
    expect(activeWindow(w, 0)).toBe(-1);
    expect(activeWindow(w, 200)).toBe(-1);
    expect(activeWindow(w, 250)).toBe(-1);
    expect(activeWindow(w, 350)).toBe(-1);
  });
  it("empty list → -1", () => { expect(activeWindow([], 5)).toBe(-1); });
});

describe("seekSeat", () => {
  const wins = [{ start: 100, end: 200 }, { start: 300, end: 400 }];
  it("lands inside a window → its index + samples into the body", () => {
    expect(seekSeat(wins, 150)).toEqual({ win: 0, ff: 50 });
    expect(seekSeat(wins, 300)).toEqual({ win: 1, ff: 0 });   // start inclusive
  });
  it("lands in a gap or past the end → null (track silent until next window)", () => {
    expect(seekSeat(wins, 250)).toBeNull();
    expect(seekSeat(wins, 200)).toBeNull();                   // end exclusive
    expect(seekSeat(wins, 999)).toBeNull();
  });
});

describe("clampProjectPos", () => {
  it("clamps non-finite and negative to 0", () => {
    expect(clampProjectPos(NaN, 1000)).toBe(0);
    expect(clampProjectPos(-5, 1000)).toBe(0);
  });
  it("wraps past the end and floors to an integer sample", () => {
    expect(clampProjectPos(1000.7, 1000)).toBe(0);      // 1000 % 1000 = 0
    expect(clampProjectPos(1500.9, 1000)).toBe(500);    // 1500 % 1000 = 500, floored
  });
  it("passes an in-range fractional position through floored", () => {
    expect(clampProjectPos(250.9, 1000)).toBe(250);
  });
  it("no projectLen → floor, clamped at 0", () => {
    expect(clampProjectPos(42.9, null)).toBe(42);
  });
});
