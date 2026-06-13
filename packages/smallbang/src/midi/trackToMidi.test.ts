import { describe, it, expect } from "vitest";
import { trackToMidi } from "./trackToMidi";
import { parseSmf } from "./parseSmf";
import { assembleSong } from "./assemble";

describe("trackToMidi", () => {
  it("emits SMF whose notes match the track", () => {
    const bytes = trackToMidi(["bpm 120", "steps 4", "lead C4 E4 G4 _"].join("\n"));
    const song = assembleSong(parseSmf(bytes));
    const pitches = song.notes.map((n) => n.note).sort((a, b) => a - b);
    expect(pitches).toEqual([60, 64, 67]); // C4 E4 G4
    expect(song.tempo[0].bpm).toBeCloseTo(120, 3);
  });
});
