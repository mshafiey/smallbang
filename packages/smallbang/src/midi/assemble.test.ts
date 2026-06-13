import { describe, it, expect } from "vitest";
import { assembleSong } from "./assemble";
import { parseSmf } from "./parseSmf";
import { writeSmf } from "./writeSmf";

describe("assembleSong", () => {
  it("pairs note on/off into beats + duration and reads tempo", () => {
    const smf = parseSmf(writeSmf({ format: 0, ppqn: 480, tracks: [[
      { tick: 0, type: "tempo", usPerQuarter: 500000 },
      { tick: 0, type: "noteOn", channel: 0, note: 60, velocity: 100 },
      { tick: 960, type: "noteOff", channel: 0, note: 60, velocity: 0 },
      { tick: 960, type: "endOfTrack" },
    ]] }));
    const song = assembleSong(smf);
    expect(song.tempo[0].bpm).toBeCloseTo(120, 6);
    expect(song.notes[0]).toMatchObject({ channel: 0, note: 60, velocity: 100 });
    expect(song.notes[0].startBeat).toBeCloseTo(0, 6);
    expect(song.notes[0].durBeat).toBeCloseTo(2, 6); // 960 ticks / 480 ppqn = 2 beats
  });
});
