import { describe, it, expect } from "vitest";
import { parseTempoLane } from "./tempo";

describe("parseTempoLane", () => {
  it("parses beat/bpm points with step default and : ramp", () => {
    const r = parseTempoLane(["0  120", "4  140 : ramp", "8  140"], [11, 12, 13], 10);
    expect(r.lane).toEqual({
      points: [
        { beat: 0, bpm: 120, interp: "step" },
        { beat: 4, bpm: 140, interp: "ramp" },
        { beat: 8, bpm: 140, interp: "step" },
      ],
    });
  });
  it("errors on a non-numeric bpm", () => {
    const r = parseTempoLane(["0  fast"], [11], 10);
    expect(r.error).toBeTruthy();
  });
  it("errors on a modifier other than ramp", () => {
    const r = parseTempoLane(["0  120 : jump"], [11], 10);
    expect(r.error).toBeTruthy();
  });
});
