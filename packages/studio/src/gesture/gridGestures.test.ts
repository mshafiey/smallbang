// packages/studio/src/gesture/gridGestures.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { deriveGridModel } from "../model/gridModel";
import { applyEdit } from "../edit/edits";
import { toggleCell, cycleVelocity } from "./gridGestures";

const cell = (text: string, r = 0, c = 0) =>
  deriveGridModel(parseTrack(text, { source: true }).ir!).sections[0].rows[r].cells[c];

describe("grid gestures (round-trip)", () => {
  it("toggleCell turns a hit into a rest in the source", () => {
    const text = "steps 4\nkick x.x.";
    const edit = toggleCell(cell(text, 0, 0))!;
    const out = applyEdit(text, edit);
    expect(out).toBe("steps 4\nkick ..x.");
    expect(parseTrack(out, { source: true }).ir!.sections[0].tracks[0].steps[0].type).toBe("rest");
  });
  it("toggleCell turns a rest into a hit", () => {
    const text = "steps 4\nkick x.x.";
    const out = applyEdit(text, toggleCell(cell(text, 0, 1))!);
    expect(out).toBe("steps 4\nkick xxx.");
    expect(parseTrack(out, { source: true }).ir!.sections[0].tracks[0].steps[1].type).toBe("hit");
  });
  it("cycleVelocity advances o -> x -> X -> o", () => {
    const text = "steps 1\nhat o";
    const out = applyEdit(text, cycleVelocity(cell(text))!);
    expect(out).toBe("steps 1\nhat x");
    const out2 = applyEdit(out, cycleVelocity(cell(out))!);
    expect(out2).toBe("steps 1\nhat X");
    const out3 = applyEdit(out2, cycleVelocity(cell(out2))!);
    expect(out3).toBe("steps 1\nhat o");
  });
  it("rejects gestures on non-editable cells (returns null)", () => {
    const c = cell("steps 4\nhat <x o> . . .", 0, 0); // cycle cell
    expect(toggleCell(c)).toBeNull();
    expect(cycleVelocity(c)).toBeNull();
  });
});
