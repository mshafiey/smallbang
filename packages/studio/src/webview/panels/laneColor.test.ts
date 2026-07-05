import { describe, it, expect } from "vitest";
import { laneColor, LANE_PALETTE } from "./laneColor";

describe("laneColor", () => {
  it("is deterministic per index and cycles the palette", () => {
    expect(laneColor(0)).toEqual(LANE_PALETTE[0]);
    expect(laneColor(LANE_PALETTE.length)).toEqual(LANE_PALETTE[0]); // wraps
    expect(laneColor(1)).not.toEqual(laneColor(0));
  });
  it("handles negative / non-finite defensively (→ slot 0)", () => {
    expect(laneColor(-1)).toEqual(LANE_PALETTE[0]);
    expect(laneColor(NaN)).toEqual(LANE_PALETTE[0]);
  });
});
