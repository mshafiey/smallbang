import { describe, it, expect } from "vitest";
import { placementOffset, projectEndSamples, planLane } from "./placement";

const SR = 1000;   // 1k samples/s for readable numbers
const BPM = 60;    // 1 beat = 1s = 1000 samples

describe("placementOffset", () => {
  it("beats via tempo, seconds directly", () => {
    expect(placementOffset({ atBeat: 2 }, BPM, SR)).toBe(2000);
    expect(placementOffset({ atSeconds: 1.5 }, BPM, SR)).toBe(1500);
    expect(placementOffset({}, BPM, SR)).toBe(0);
  });
});

describe("projectEndSamples", () => {
  it("max of offset + bodyLen across lanes; loop counts as one body", () => {
    const lanes = [
      { placements: [{ atBeat: 0 }, { atBeat: 4, loop: true }], bodyLen: 1000 },
      { placements: [{ atBeat: 2 }], bodyLen: 5000 },
    ];
    expect(projectEndSamples(lanes, BPM, SR)).toBe(7000);  // lane2: 2000 + 5000
  });
  it("never below 1", () => {
    expect(projectEndSamples([], BPM, SR)).toBe(1);
  });
});

describe("planLane", () => {
  it("non-loop windows: body length, cut by the next placement", () => {
    const lane = { placements: [{ atBeat: 0 }, { atBeat: 1.5 }], bodyLen: 2000 };
    const plan = planLane(lane, BPM, SR, 10000);
    expect(plan.map((p) => [p.offset, p.window])).toEqual([[0, 1500], [1500, 2000]]);
  });
  it("loop window extends to next placement / project end", () => {
    const lane = { placements: [{ atBeat: 0, loop: true }, { atBeat: 5 }], bodyLen: 800 };
    const plan = planLane(lane, BPM, SR, 9000);
    expect(plan.map((p) => [p.offset, p.window])).toEqual([[0, 5000], [5000, 800]]);
  });
  it("last loop runs to project end", () => {
    const plan = planLane({ placements: [{ atBeat: 2, loop: true }], bodyLen: 500 }, BPM, SR, 9000);
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ offset: 2000, window: 7000 });
  });
  it("sorts by offset regardless of source order", () => {
    const plan = planLane({ placements: [{ atBeat: 4 }, { atBeat: 0 }], bodyLen: 100 }, BPM, SR, 9000);
    expect(plan.map((p) => p.offset)).toEqual([0, 4000]);
  });
  it("same-offset duplicates: the earlier gets a zero window (later wins)", () => {
    const plan = planLane({ placements: [{ atBeat: 1 }, { atBeat: 1 }], bodyLen: 100 }, BPM, SR, 9000);
    expect(plan.map((p) => p.window)).toEqual([0, 100]);
  });
  it("a trimmed placement's footprint is its trim window, not the full body", () => {
    // body 5000 samples; trim 0..2 beats = 2000 samples
    const lane = { placements: [{ atBeat: 0, trim: { startBeat: 0, endBeat: 2 } }, { atBeat: 8 }], bodyLen: 5000 };
    const plan = planLane(lane, BPM, SR, 20000);
    expect(plan.map((p) => [p.offset, p.window])).toEqual([[0, 2000], [8000, 5000]]);
  });
  it("projectEnd uses per-placement footprints", () => {
    const lanes = [{ placements: [{ atBeat: 10, trim: { startBeat: 0, endBeat: 1 } }], bodyLen: 50000 }];
    expect(projectEndSamples(lanes, BPM, SR)).toBe(11000);   // 10000 + 1000 (trim), not + 50000
  });
});
