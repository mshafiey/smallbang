import { describe, it, expect } from "vitest";
import { activeWindow } from "./schedule";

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
