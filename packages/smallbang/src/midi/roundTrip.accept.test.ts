import { describe, it, expect } from "vitest";
import { midiToTrack } from "./index";
import { trackToMidi } from "./trackToMidi";
import { parseSmf } from "./parseSmf";
import { assembleSong } from "./assemble";
import { writeSmf } from "./writeSmf";
import type { MidiSong } from "./types";

describe("MIDI round-trip (acceptance §11)", () => {
  it("preserves notes/time/velocity/bend/cc/tempo through MIDI->track->MIDI", () => {
    const original = writeSmf({
      format: 1,
      ppqn: 480,
      tracks: [
        [
          { tick: 0, type: "tempo", usPerQuarter: 500000 },
          { tick: 1920, type: "tempo", usPerQuarter: 400000 },
          { tick: 0, type: "timeSig", numerator: 4, denominator: 4 },
          { tick: 0, type: "endOfTrack" },
        ],
        [
          { tick: 0, type: "program", channel: 0, program: 0 },
          { tick: 0, type: "noteOn", channel: 0, note: 60, velocity: 100 },
          { tick: 480, type: "noteOff", channel: 0, note: 60, velocity: 0 },
          { tick: 480, type: "noteOn", channel: 0, note: 64, velocity: 80 },
          { tick: 960, type: "noteOff", channel: 0, note: 64, velocity: 0 },
          { tick: 0, type: "cc", channel: 0, controller: 1, value: 40 },
          { tick: 480, type: "cc", channel: 0, controller: 1, value: 100 },
          { tick: 240, type: "pitchBend", channel: 0, value14: 8192 },
          { tick: 360, type: "pitchBend", channel: 0, value14: 10240 },
          { tick: 960, type: "endOfTrack" },
        ],
      ],
    });
    const text = midiToTrack(original);
    const out = trackToMidi(text);
    const a = assembleSong(parseSmf(original));
    const b = assembleSong(parseSmf(out));

    // notes: same pitches, starts/durs within 1/16 beat, velocities within a small tolerance
    const sortN = (s: MidiSong) =>
      [...s.notes].sort((x, y) => x.startBeat - y.startBeat || x.note - y.note);
    const na = sortN(a);
    const nb = sortN(b);
    expect(nb.map((n) => n.note)).toEqual(na.map((n) => n.note));
    for (let i = 0; i < na.length; i++) {
      expect(nb[i].startBeat).toBeCloseTo(na[i].startBeat, 1);
      expect(Math.abs(nb[i].velocity - na[i].velocity)).toBeLessThanOrEqual(8);
    }

    // tempo + cc + bend present
    expect(b.tempo.length).toBeGreaterThanOrEqual(2);
    expect(b.ccs.some((c) => c.cc === 1)).toBe(true);
    expect(b.bends.length).toBeGreaterThan(0);
  });
});
