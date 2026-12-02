import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { derivePianoModel } from "../model/pianoModel";
import { applyEdit } from "../edit/edits";
import { setPitch, removeNote } from "./pianoGestures";

const note = (text: string, n = 0) => derivePianoModel(parseTrack(text, { source: true }).ir!).sections[0].notes[n];

describe("piano gestures (round-trip)", () => {
  it("setPitch rewrites the note token and re-parses to the new pitch", () => {
    const text = "steps 4\nlead C4 . . .";
    const out = applyEdit(text, setPitch(note(text), 67)!); // -> G4
    expect(out).toBe("steps 4\nlead G4 . . .");
    expect(parseTrack(out, { source: true }).ir!.sections[0].tracks[0].steps[0]).toMatchObject({ type: "note", pitches: [67] });
  });
  it("removeNote turns the note into a rest", () => {
    const text = "steps 4\nlead C4 . . .";
    const out = applyEdit(text, removeNote(note(text))!);
    expect(out).toBe("steps 4\nlead . . . .");
  });
  it("rejects edit-in-code notes (chord) -> null", () => {
    expect(setPitch(note("steps 4\nlead C4+E4 . . ."), 67)).toBeNull();
  });
});
