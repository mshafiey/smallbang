// packages/studio/src/model/pianoModel.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { derivePianoModel } from "./pianoModel";

describe("derivePianoModel", () => {
  it("maps a pitched row's notes to {step, pitch, gateSteps, loc}", () => {
    const ir = parseTrack("steps 4\nlead C4 _ E4 .", { source: true }).ir!;
    const notes = derivePianoModel(ir).sections[0].notes;
    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatchObject({ step: 0, pitch: 60, gateSteps: 2, editable: true }); // C4 held over the `_`
    expect(notes[1]).toMatchObject({ step: 2, pitch: 64, gateSteps: 1, editable: true }); // E4
  });
  it("a chord note is rendered but edit-in-code", () => {
    const ir = parseTrack("steps 4\nlead C4+E4 . . .", { source: true }).ir!;
    expect(derivePianoModel(ir).sections[0].notes[0].editable).toBe(false);
  });
  it("ignores drum rows (only pitched rows appear)", () => {
    const ir = parseTrack("steps 4\nkick x x x x\nlead C4 . . .", { source: true }).ir!;
    const secs = derivePianoModel(ir).sections[0];
    expect(secs.notes.every((n) => n.row === "lead")).toBe(true);
  });
});
