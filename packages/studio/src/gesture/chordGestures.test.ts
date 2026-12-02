import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { deriveGridModel } from "../model/gridModel";
import { addChord, noteToChord, removeChord } from "./chordGestures";

const cells = (text: string) => {
  const ir = parseTrack(text, { source: true }).ir!;
  return deriveGridModel(ir, text).sections[0].rows[0].cells;
};

describe("chordGestures", () => {
  it("addChord writes one X+Y+Z token over the rest span", () => {
    const c = cells("steps 4\n\n[a]\nlead C4 . . .");
    const e = addChord(c[1], [60, 64, 67]);
    expect(e).toMatchObject({ text: "C4+E4+G4" });
    expect(e!.line).toBe(4);
  });
  it("addChord refuses a non-rest / non-editable cell", () => {
    const c = cells("steps 4\n\n[a]\nlead C4 . . .");
    expect(addChord(c[0], [60, 64, 67])).toBeNull(); // a note, not a rest
  });
  it("noteToChord converts an editable single note", () => {
    const c = cells("steps 4\n\n[a]\nlead C4 . . .");
    expect(noteToChord(c[0], [60, 64, 67])).toMatchObject({ text: "C4+E4+G4" });
  });
  it("noteToChord refuses a chord cell", () => {
    const c = cells("steps 4\n\n[a]\nlead C4+E4+G4 . . .");
    expect(noteToChord(c[0], [60, 64, 67])).toBeNull();
  });
  it("removeChord replaces the whole chord token with '.'", () => {
    const c = cells("steps 4\n\n[a]\nlead C4+E4+G4 . . .");
    expect(removeChord(c[0])).toMatchObject({ text: "." });
  });
  it("removeChord refuses a single note and a rolled chord", () => {
    const single = cells("steps 4\n\n[a]\nlead C4 . . .");
    expect(removeChord(single[0])).toBeNull();
    const rolled = cells("steps 4\n\n[a]\nlead C4+E4+G4*2 . . .");
    expect(removeChord(rolled[0])).toBeNull();
  });
});
