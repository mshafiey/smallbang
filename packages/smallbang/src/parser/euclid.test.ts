import { describe, it, expect } from "vitest";
import { bjorklund, rotateRight } from "./euclid";

// Render a boolean pattern as a grid string for readable assertions.
const grid = (arr: boolean[]): string => arr.map((b) => (b ? "x" : ".")).join("");

describe("bjorklund — standard Euclidean rhythms", () => {
  // Hand-checked against Toussaint's canonical Bjorklund output (hit on slot 0).
  it("(3,8) is the tresillo x..x..x.", () => {
    expect(grid(bjorklund(3, 8))).toBe("x..x..x.");
  });
  it("(5,8) is x.xx.xx. (standard Bjorklund convention)", () => {
    expect(grid(bjorklund(5, 8))).toBe("x.xx.xx.");
  });
  it("(4,16) is four-on-the-floor x...x...x...x...", () => {
    expect(grid(bjorklund(4, 16))).toBe("x...x...x...x...");
  });
  it("(1,16) is a single hit on the first slot", () => {
    expect(grid(bjorklund(1, 16))).toBe("x...............");
  });
  it("(16,16) is all hits", () => {
    expect(grid(bjorklund(16, 16))).toBe("xxxxxxxxxxxxxxxx");
  });
  it("returns exact boolean arrays, not just grids", () => {
    expect(bjorklund(3, 8)).toEqual([true, false, false, true, false, false, true, false]);
  });
  it("k >= n yields all hits; k <= 0 yields all rests", () => {
    expect(bjorklund(8, 4)).toEqual([true, true, true, true]);
    expect(bjorklund(0, 4)).toEqual([false, false, false, false]);
  });
});

describe("rotateRight", () => {
  it("rotates a pattern right by R slots", () => {
    expect(grid(rotateRight(bjorklund(3, 8), 1))).toBe(".x..x..x");
    expect(grid(rotateRight(bjorklund(4, 16), 2))).toBe("..x...x...x...x.");
  });
  it("takes R mod length and handles negatives", () => {
    const p = bjorklund(3, 8);
    expect(rotateRight(p, 8)).toEqual(p);
    expect(rotateRight(p, 0)).toEqual(p);
    expect(grid(rotateRight(p, -1))).toBe(grid(rotateRight(p, 7)));
  });
});
