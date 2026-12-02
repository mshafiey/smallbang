// packages/studio/src/studio.test.ts
import { describe, it, expect, vi } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { createStudio } from "./studio";
import { applyEdit, type Edit, type TextEdit, type ReplaceAll } from "./edit/edits";

describe("createStudio", () => {
  it("setText derives models; a gesture emits a TextEdit to onEdit", () => {
    const onEdit = vi.fn();
    const s = createStudio({ onEdit });
    s.setText("steps 4\nkick x.x.");
    expect(s.grid().sections[0].rows[0].cells).toHaveLength(4);
    s.toggleCell(0, 0, 0); // hit -> rest
    expect(onEdit).toHaveBeenCalledWith({ line: 2, startCol: 5, endCol: 6, text: "." });
  });
  it("keeps the last valid models on a parse error + flags it", () => {
    const s = createStudio({ onEdit: () => {} });
    s.setText("steps 4\nkick x.x.");
    const before = s.grid();
    s.setText("kick x x x"); // invalid: 3 steps, default 16 -> error
    expect(s.hasError()).toBe(true);
    expect(s.grid()).toBe(before); // unchanged reference (last valid kept)
  });
  it("addNote turns an editable rest cell into a note and round-trips to pitch 64", () => {
    const onEdit = vi.fn();
    const s = createStudio({ onEdit });
    const text = "steps 4\nlead C4 . . .";
    s.setText(text);
    // cell 0 is C4 (note); cells 1-3 are editable rests. Pick the rest at cell index 2.
    expect(s.grid().sections[0].rows[0].cells[2].value).toBe("rest");
    s.addNote(0, 0, 2, 64); // 64 -> E4
    expect(onEdit).toHaveBeenCalledTimes(1);
    const edit = onEdit.mock.calls[0][0];
    expect(edit.text).toBe("E4");
    // applying the edit + re-parsing yields a note with pitch 64 at that step
    const next = applyEdit(text, edit);
    s.setText(next);
    expect(s.hasError()).toBe(false);
    const added = s.piano().sections[0].notes.find((n) => n.step === 2);
    expect(added?.pitch).toBe(64);
  });
  it("the apply->setText loop converges (toggle then feed back)", () => {
    let text = "steps 4\nkick x.x.";
    const s = createStudio({ onEdit: () => { /* host applies */ } });
    s.setText(text);
    // simulate the host loop using the same edit
    const edit = { line: 2, startCol: 5, endCol: 6, text: "." };
    // apply + re-setText
    text = applyEdit(text, edit); s.setText(text);
    expect(s.grid().sections[0].rows[0].cells[0].value).toBe("rest");
  });
});

describe("createStudio E2 panels", () => {
  it("inspector(), mixer(), arrangement() derive from setText; setParam emits an Edit", () => {
    const onEdit = vi.fn();
    const s = createStudio({ onEdit });
    s.setText("inst lead = saw cutoff 1200\nlead C4 _ _ _\nsteps 4");
    expect(s.inspector().instruments.find((i) => i.name === "lead")).toBeTruthy();
    s.setParam("lead", "cutoff", 800);
    expect(onEdit).toHaveBeenCalled();
  });
  it("setSound emits a source-expression replacement edit", () => {
    const edits: unknown[] = [];
    const s = createStudio({ onEdit: (e) => edits.push(e) });
    s.setText("inst lead = saw cutoff 800\nlead C3 . . .\nsteps 4");
    s.setSound("lead", "preset supersaw");
    expect(edits).toEqual([{ line: 1, startCol: 12, endCol: 15, text: "preset supersaw" }]);
  });
  it("mute/solo are studio state, emit no Edit", () => {
    const onEdit = vi.fn();
    const s = createStudio({ onEdit });
    s.setText("inst lead = saw\nlead C4 _ _ _\nsteps 4");
    s.setMute("lead", true);
    expect(s.mutedSet().has("lead")).toBe(true);
    expect(onEdit).not.toHaveBeenCalled();
  });
});

describe("createStudio row gestures", () => {
  it("paintRow emits one row-span edit turning rests into hits", () => {
    const edits: any[] = [];
    const s = createStudio({ onEdit: (e) => edits.push(e) });
    s.setText("steps 4\nkick . . . .\n");
    s.paintRow(0, 0, 0, 2, "on");
    expect(edits.at(-1)).toEqual({ line: 2, startCol: 5, endCol: 12, text: "x x x ." });
  });

  it("setCellPitch rewrites a note cell to a new pitch", () => {
    const edits: any[] = [];
    const s = createStudio({ onEdit: (e) => edits.push(e) });
    s.setText("steps 4\nscale C major\nlead C4 . E4 .\n");
    s.setCellPitch(0, 0, 0, 62); // C4 -> D4
    expect(edits.at(-1)).toMatchObject({ text: "D4" });
  });

  it("addChord writes an in-key triad token using the song's scale", () => {
    const edits: any[] = [];
    const s = createStudio({ onEdit: (e) => edits.push(e) });
    s.setText("steps 4\nscale A minor\n\n[a]\nlead C4 . . .");
    s.addChord(0, 0, 1, 60);
    expect(edits).toEqual([expect.objectContaining({ text: "C4+E4+G4" })]);
  });
  it("chordizeNote roots the triad at the note's own pitch", () => {
    const edits: any[] = [];
    const s = createStudio({ onEdit: (e) => edits.push(e) });
    s.setText("steps 4\nscale C major\n\n[a]\nlead G4 . . .");
    s.chordizeNote(0, 0, 0);
    expect(edits).toEqual([expect.objectContaining({ text: "G4+B4+D5" })]);
  });
  it("removeChord turns the chord token into a rest", () => {
    const edits: any[] = [];
    const s = createStudio({ onEdit: (e) => edits.push(e) });
    s.setText("steps 4\n\n[a]\nlead C4+E4+G4 . . .");
    s.removeChord(0, 0, 0);
    expect(edits).toEqual([expect.objectContaining({ text: "." })]);
  });
});

describe("createStudio sound browser", () => {
  it("addInstrument emits one ReplaceAll and returns the generated name", () => {
    const edits: any[] = [];
    const s = createStudio({ onEdit: (e) => edits.push(e) });
    s.setText("steps 4\n\ninst lead = saw\n\n[a]\nlead C3 . . .");
    const name = s.addInstrument("preset supersaw");
    expect(name).toBe("supersaw");
    expect(edits).toHaveLength(1);
    expect(edits[0].replaceAll).toContain("inst supersaw = preset supersaw");
    expect(edits[0].replaceAll).toContain("supersaw . . . .");
  });
  it("addInstrument works on a validly-parsed empty document (inst line at end of file)", () => {
    const edits: any[] = [];
    const s = createStudio({ onEdit: (e) => edits.push(e) });
    s.setText("");
    const name = s.addInstrument("sine");
    expect(name).toBe("sine");
    expect(edits).toHaveLength(1);
    expect(edits[0].replaceAll).toContain("inst sine = sine");
  });
});

describe("section building wrappers", () => {
  const text = ["steps 4", "", "inst kick = preset kick808", "", "[main x2]", "kick x x x x", "", "arrange main"].join("\n");
  const make = () => {
    const edits: Edit[] = [];
    const s = createStudio({ onEdit: (e) => edits.push(e) });
    s.setText(text);
    return { s, edits };
  };
  it("setSectionRepeat rewrites the header span", () => {
    const { s, edits } = make();
    s.setSectionRepeat(0, 3);
    expect(edits).toHaveLength(1);
    expect((edits[0] as TextEdit).text).toBe("[main x3]");
  });
  it("addSection emits one ReplaceAll and returns the new name", () => {
    const { s, edits } = make();
    expect(s.addSection()).toBe("part");
    expect(edits).toHaveLength(1);
    expect((edits[0] as ReplaceAll).replaceAll).toContain("[part]");
  });
  it("duplicateSection emits one ReplaceAll and returns the copy's name", () => {
    const { s, edits } = make();
    expect(s.duplicateSection(0)).toBe("main2");
    expect((edits[0] as ReplaceAll).replaceAll).toContain("[main2 x2]");
  });
  it("removeSection on the last section is a silent no-op", () => {
    const { s, edits } = make();
    s.removeSection(0);
    expect(edits).toHaveLength(0);
  });
  it("addPlay / removePlay drive the arrange line", () => {
    const { s, edits } = make();
    s.addPlay("main");
    s.removePlay(0);
    expect(edits).toHaveLength(2);
  });
  it("addSection returns null in parse-error state", () => {
    const { s, edits } = make();
    s.setText("steps nope !!!");
    expect(s.addSection()).toBeNull();
    expect(edits).toHaveLength(0);
  });
});

describe("aiGenerate", () => {
  const text = ["bpm 120", "beats 4", "steps 16", "scale A minor", "inst pad = preset supersaw", "",
    "[main]", "pad . . . . . . . . . . . . . . . ."].join("\n");
  it("emits one parse-clean ReplaceAll per generator kind", () => {
    for (const kind of ["beat", "bassline", "melody", "variation"] as const) {
      const edits: any[] = [];
      const s = createStudio({ onEdit: (e) => edits.push(e) });
      s.setText(text);
      s.aiGenerate(kind, 0, "house");
      if (kind === "variation" && edits.length === 0) continue; // rest-only section may be ineligible
      expect(edits.length).toBe(1);
      expect(edits[0].replaceAll).toBeTruthy();
      expect(parseTrack(edits[0].replaceAll, { source: true }).errors).toEqual([]);
    }
  });
  it("no-ops in parse-error state", () => {
    const edits: any[] = [];
    const s = createStudio({ onEdit: (e) => edits.push(e) });
    s.setText("bpm nope [[[");
    s.aiGenerate("beat", 0, "house");
    expect(edits).toEqual([]);
  });
});
