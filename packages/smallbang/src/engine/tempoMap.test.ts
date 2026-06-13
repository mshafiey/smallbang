// src/engine/tempoMap.test.ts
import { describe, it, expect } from "vitest";
import { TempoMap } from "./tempoMap";
import { stepDuration } from "./timing";

describe("TempoMap", () => {
  it("constant tempo: beatToSeconds matches the legacy stepDuration math", () => {
    const bpm = 120, beats = 4, steps = 16;
    const map = new TempoMap(bpm, []);
    const stepDur = stepDuration(bpm, steps, beats); // seconds per grid step
    for (let i = 0; i < 64; i++) {
      const beat = (i * beats) / steps;
      expect(map.beatToSeconds(beat)).toBeCloseTo(i * stepDur, 12);
    }
  });

  it("step tempo change: 1 beat at 60bpm then 1 beat at 120bpm", () => {
    const map = new TempoMap(120, [
      { beat: 0, bpm: 60, interp: "step" },
      { beat: 1, bpm: 120, interp: "step" },
    ]);
    expect(map.beatToSeconds(0)).toBeCloseTo(0, 12);
    expect(map.beatToSeconds(1)).toBeCloseTo(1.0, 12);   // 1 beat @60bpm = 1.0s
    expect(map.beatToSeconds(2)).toBeCloseTo(1.5, 12);   // + 1 beat @120bpm = 0.5s
  });

  it("ramp tempo change integrates 1/bpm (60 -> 120 over 1 beat)", () => {
    const map = new TempoMap(120, [
      { beat: 0, bpm: 60, interp: "ramp" },
      { beat: 1, bpm: 120, interp: "step" },
    ]);
    // closed form: 60 * Δbeats * ln(b/a) / (b - a) = 60 * 1 * ln(2) / 60
    expect(map.beatToSeconds(1)).toBeCloseTo(Math.log(2), 9);
  });

  it("secondsToBeat ramp inverse: closed-form check at ln(2) seconds", () => {
    // For a ramp 60->120bpm over 1 beat, the forward integral gives beat 1 at ln(2) seconds.
    // Inverting at exactly ln(2) must independently recover beat 1.0.
    const map = new TempoMap(120, [
      { beat: 0, bpm: 60, interp: "ramp" },
      { beat: 1, bpm: 120, interp: "step" },
    ]);
    expect(map.secondsToBeat(Math.log(2))).toBeCloseTo(1.0, 9);
  });

  it("secondsToBeat inverts beatToSeconds", () => {
    const map = new TempoMap(90, [
      { beat: 0, bpm: 90, interp: "step" },
      { beat: 4, bpm: 140, interp: "ramp" },
      { beat: 8, bpm: 140, interp: "step" },
    ]);
    for (const beat of [0, 1.5, 4, 6.25, 8, 11]) {
      expect(map.secondsToBeat(map.beatToSeconds(beat))).toBeCloseTo(beat, 9);
    }
  });

  it("beatToSample rounds seconds * sampleRate", () => {
    const map = new TempoMap(120, []);
    expect(map.beatToSample(1, 44100)).toBe(Math.round(0.5 * 44100));
  });
});
