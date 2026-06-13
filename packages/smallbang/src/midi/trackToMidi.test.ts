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

  it("round-trips timeline (off-grid) notes through trackToMidi", () => {
    const bytes = trackToMidi(
      ["bpm 120", "steps 4", "timeline lead", "  0 C4@100 0.5", "  0.5 E4@90 0.5"].join("\n"),
    );
    const song = assembleSong(parseSmf(bytes));
    const byNote = new Map(song.notes.map((n) => [n.note, n]));
    expect(byNote.has(60)).toBe(true); // C4
    expect(byNote.has(64)).toBe(true); // E4
    expect(byNote.get(60)!.velocity).toBe(100);
    expect(byNote.get(64)!.velocity).toBe(90);
  });
});
