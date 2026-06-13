import { describe, it, expect } from "vitest";
import { buildTimelineTriggers } from "./timelineTriggers";
import { TempoMap } from "./tempoMap";

describe("buildTimelineTriggers", () => {
  it("resolves beats to samples via the tempo map", () => {
    const map = new TempoMap(120, []); // 0.5s per beat
    const trigs = buildTimelineTriggers(
      [{ name: "lead", events: [{ beat: 2, durBeats: 1, pitch: 69, velocity: 1 }] }],
      map, 44100,
    );
    expect(trigs[0].startSample).toBe(Math.round(1.0 * 44100)); // beat 2 @120 = 1.0s
    expect(trigs[0].gateSeconds).toBeCloseTo(0.5, 9);
    expect(trigs[0].freq).toBeCloseTo(440, 6);
  });
  it("resolves s-suffixed times via secondsToBeat", () => {
    const map = new TempoMap(120, []);
    const trigs = buildTimelineTriggers(
      [{ name: "x", events: [{ beat: -1, durBeats: -1, timeSeconds: 1.5, durSeconds: 0.5, pitch: 60, velocity: 1 }] }],
      map, 44100,
    );
    expect(trigs[0].startSample).toBe(Math.round(1.5 * 44100));
    expect(trigs[0].gateSeconds).toBeCloseTo(0.5, 9);
  });
});
