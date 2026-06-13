import { describe, it, expect } from "vitest";
import { parseSmf } from "./parseSmf";
import { writeSmf } from "./writeSmf";

describe("parseSmf round-trips writeSmf", () => {
  it("parses a format-0 file with one note + tempo", () => {
    // Build bytes with writeSmf, then parse them back.
    const bytes = writeSmf({
      format: 0, ppqn: 480,
      tracks: [[
        { tick: 0, type: "tempo", usPerQuarter: 500000 },          // 120 bpm
        { tick: 0, type: "noteOn", channel: 0, note: 60, velocity: 100 },
        { tick: 480, type: "noteOff", channel: 0, note: 60, velocity: 0 },
        { tick: 480, type: "endOfTrack" },
      ]],
    });
    const smf = parseSmf(bytes);
    expect(smf.format).toBe(0);
    expect(smf.ppqn).toBe(480);
    expect(smf.tracks[0]).toContainEqual({ tick: 0, type: "noteOn", channel: 0, note: 60, velocity: 100 });
    expect(smf.tracks[0]).toContainEqual({ tick: 480, type: "noteOff", channel: 0, note: 60, velocity: 0 });
    expect(smf.tracks[0]).toContainEqual({ tick: 0, type: "tempo", usPerQuarter: 500000 });
  });

  it("handles running status (consecutive noteOn without repeated status byte)", () => {
    const bytes = writeSmf({ format: 0, ppqn: 96, tracks: [[
      { tick: 0, type: "noteOn", channel: 0, note: 60, velocity: 80 },
      { tick: 0, type: "noteOn", channel: 0, note: 64, velocity: 80 },
      { tick: 96, type: "noteOff", channel: 0, note: 60, velocity: 0 },
      { tick: 96, type: "noteOff", channel: 0, note: 64, velocity: 0 },
      { tick: 96, type: "endOfTrack" },
    ]] });
    const smf = parseSmf(bytes);
    const ons = smf.tracks[0].filter((e) => e.type === "noteOn");
    expect(ons).toHaveLength(2);
  });
});
