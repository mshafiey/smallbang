import { describe, it, expect } from "vitest";
import { parseAutoLane } from "./auto";

describe("parseAutoLane", () => {
  it("parses raw ccN points (raw cc carries no audio param)", () => {
    const r = parseAutoLane("lead cc74", ["0.0  40", "2.0  120"], [2, 3], 1);
    expect(r.lane).toMatchObject({ target: "lead", cc: 74, param: undefined });
    expect(r.lane?.points).toEqual([
      { beat: 0, value: 40, interp: "ramp" },
      { beat: 2, value: 120, interp: "ramp" },
    ]);
  });
  it("the cutoff alias carries the cutoff param", () => {
    const r = parseAutoLane("lead cutoff", ["0.0  40", "2.0  120"], [2, 3], 1);
    expect(r.lane).toMatchObject({ target: "lead", cc: 74, param: "cutoff" });
  });
  it("expands an alias to its cc", () => {
    const r = parseAutoLane("lead pan", ["0  64"], [2], 1);
    expect(r.lane).toMatchObject({ target: "lead", cc: 10, param: "pan" });
  });
  it("honors : step", () => {
    const r = parseAutoLane("lead cutoff", ["0  900 : step"], [2], 1);
    expect(r.lane?.points[0]).toEqual({ beat: 0, value: 900, interp: "step" });
  });
  it("errors on unknown target", () => {
    expect(parseAutoLane("lead wibble", ["0 1"], [2], 1).error).toBeTruthy();
  });
  it("errors on a malformed point line", () => {
    expect(parseAutoLane("lead cutoff", ["0 fast"], [2], 1).error).toBeTruthy();
  });
});
