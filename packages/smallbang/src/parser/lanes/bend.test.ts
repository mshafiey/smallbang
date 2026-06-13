import { describe, it, expect } from "vitest";
import { parseBendLane } from "./bend";

describe("parseBendLane", () => {
  it("parses signed semitone points, ramp default", () => {
    const r = parseBendLane("lead", ["1.50  0", "1.75  +2"], [2, 3], 1);
    expect(r.lane).toEqual({
      target: "lead",
      points: [
        { beat: 1.5, value: 0, interp: "ramp" },
        { beat: 1.75, value: 2, interp: "ramp" },
      ],
    });
  });
  it("honors : step", () => {
    const r = parseBendLane("lead", ["0  -1.5 : step"], [2], 1);
    expect(r.lane?.points[0]).toEqual({ beat: 0, value: -1.5, interp: "step" });
  });
});
