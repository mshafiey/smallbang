// packages/studio/src/studio.test.ts
import { describe, it, expect, vi } from "vitest";
import { createStudio } from "./studio";
import { applyEdit } from "./edit/edits";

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
