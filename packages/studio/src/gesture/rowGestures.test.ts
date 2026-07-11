import { describe, it, expect } from "vitest";
import { paintRow, setGate } from "./rowGestures";
import type { GridRow, GridCell } from "../model/gridModel";

function cell(display: string, value: GridCell["value"], editable = true, col?: number): GridCell {
  return { value, display, editable, loc: { line: 1, startCol: col ?? 0, endCol: (col ?? 0) + 1 }, source: display };
}
function tokenRow(specs: [string, GridCell["value"], boolean?][]): GridRow {
  let col = 5;
  const cells = specs.map(([d, v, e]) => { const c = cell(d, v, e ?? true, col); col += 2; return c; });
  return { name: "r", kind: "pitched", cells };
}

describe("paintRow", () => {
  it("paints hits ON across an editable range", () => {
    const r = tokenRow([[".", "rest"], [".", "rest"], [".", "rest"], [".", "rest"]]);
    expect(paintRow(r, 1, 2, "on")).toEqual({ line: 1, startCol: 5, endCol: 12, text: ". x x ." });
  });
  it("paints OFF and skips non-editable cells in range", () => {
    const r = tokenRow([["x", "hit"], ["*2", "other", false], ["x", "hit"]]);
    expect(paintRow(r, 0, 2, "off")).toEqual({ line: 1, startCol: 5, endCol: 10, text: ". *2 ." });
  });
  it("normalizes reversed ranges", () => {
    const r = tokenRow([[".", "rest"], [".", "rest"]]);
    expect(paintRow(r, 1, 0, "on")).toEqual({ line: 1, startCol: 5, endCol: 8, text: "x x" });
  });
});

describe("setGate", () => {
  it("extends a note with ties over following rests", () => {
    const r = tokenRow([["C4", "note"], [".", "rest"], [".", "rest"], [".", "rest"]]);
    expect(setGate(r, 0, 3)).toEqual({ line: 1, startCol: 5, endCol: 12, text: "C4 _ _ ." });
  });
  it("shrinks a note, reverting ties to rests", () => {
    const r = tokenRow([["C4", "note"], ["_", "other"], ["_", "other"], [".", "rest"]]);
    // holds render non-editable, but re-serialize rebuilds the whole span from overrides+source
    expect(setGate(r, 0, 1)).toEqual({ line: 1, startCol: 5, endCol: 12, text: "C4 . . ." });
  });
  it("caps the gate at the next note", () => {
    const r = tokenRow([["C4", "note"], [".", "rest"], ["E4", "note"], [".", "rest"]]);
    expect(setGate(r, 0, 4)).toEqual({ line: 1, startCol: 5, endCol: 12, text: "C4 _ E4 ." });
  });
});
