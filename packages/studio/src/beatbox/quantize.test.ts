import { describe, it, expect } from "vitest";
import { quantizeToGrid } from "./quantize";

// bpm 120, beats 4 => bar = 2 s; steps 8 => stepSec = 0.25 s.
const ctx = { bpm: 120, beats: 4, steps: 8, bars: 1, startSec: 0 };

describe("quantizeToGrid", () => {
  it("snaps each hit to its nearest step in its lane", () => {
    const out = quantizeToGrid([
      { timeSec: 0.0, lane: "kick" },   // step 0
      { timeSec: 0.51, lane: "snare" }, // ~step 2
      { timeSec: 0.24, lane: "hat" },   // ~step 1
    ], ctx);
    expect(out.kick).toEqual([true, false, false, false, false, false, false, false]);
    expect(out.snare[2]).toBe(true);
    expect(out.hat[1]).toBe(true);
  });
  it("honours startSec and drops hits outside the window", () => {
    const out = quantizeToGrid([
      { timeSec: 1.0, lane: "kick" },  // startSec 1.0 -> local 0 -> step 0
      { timeSec: 5.0, lane: "hat" },   // far past the bar -> dropped
    ], { ...ctx, startSec: 1.0 });
    expect(out.kick[0]).toBe(true);
    expect(out.hat.some(Boolean)).toBe(false);
  });
  it("collapses two hits on the same step/lane to one cell", () => {
    const out = quantizeToGrid([
      { timeSec: 0.0, lane: "kick" },
      { timeSec: 0.02, lane: "kick" },
    ], ctx);
    expect(out.kick.filter(Boolean).length).toBe(1);
  });
  it("2 bars gives a steps*bars-length pattern", () => {
    const out = quantizeToGrid([{ timeSec: 2.0, lane: "kick" }], { ...ctx, bars: 2 }); // start of bar 2
    expect(out.kick.length).toBe(16);
    expect(out.kick[8]).toBe(true);
  });
});
