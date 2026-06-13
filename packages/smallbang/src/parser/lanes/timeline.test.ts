import { describe, it, expect } from "vitest";
import { parseTimelineLane } from "./timeline";
import { DEFAULT_SCALE } from "../../engine/notes";

describe("parseTimelineLane", () => {
  it("parses beats and @vel and durations", () => {
    const r = parseTimelineLane("lead", ["0.00  C4@100  0.50", "0.50  E4@90  0.50"], [2, 3], 1, DEFAULT_SCALE);
    expect(r.timeline?.name).toBe("lead");
    expect(r.timeline?.events[0]).toMatchObject({ beat: 0, velocity: 100 / 127, durBeats: 0.5 });
    expect(r.timeline?.events[0].pitch).toBeCloseTo(60, 9);
  });
  it("accepts an s-suffixed time/duration (carried as seconds marker)", () => {
    const r = parseTimelineLane("lead", ["1.5s  C4  0.5s"], [2], 1, DEFAULT_SCALE);
    expect(r.timeline?.events[0]).toMatchObject({ beat: -1, durBeats: -1 }); // sentinel: see note
  });
});
