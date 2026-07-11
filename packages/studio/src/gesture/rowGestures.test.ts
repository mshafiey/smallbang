import { describe, it, expect } from "vitest";
import { paintRow, setGate, setCellPitch } from "./rowGestures";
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
  it("caps the gate at a shared-loc tie run instead of failing", () => {
    // C4 note (own loc) followed by a 2-cell hold run sharing ONE loc (source "2_"), then a rest.
    const shared = { line: 1, startCol: 8, endCol: 10 };
    const r: GridRow = { name: "r", kind: "pitched", cells: [
      { value: "note", display: "C4", editable: true, loc: { line: 1, startCol: 5, endCol: 7 }, source: "C4", pitch: 60 },
      { value: "other", display: "_", editable: false, loc: shared, source: "2_" },
      { value: "other", display: "_", editable: false, loc: shared, source: "2_" },
      { value: "rest", display: ".", editable: true, loc: { line: 1, startCol: 11, endCol: 12 }, source: "." },
    ] };
    // Asking to extend across the shared run: the run is a boundary; no override lands on it.
    // With no overrides possible before the cap... extend must cap and, if no override was produced, return null is WRONG only when a valid partial edit exists.
    // Here NO editable cell exists between the note and the shared run, so there is genuinely nothing to change: null is acceptable.
    // The REAL regression: shrink must not corrupt/fail — setGate(r, 0, 1) beyond-gate hits the shared tie run: cannot revert it individually -> stop -> nothing to change -> null (no exception, no bad edit).
    expect(setGate(r, 0, 4)).toBeNull();
    expect(setGate(r, 0, 1)).toBeNull();
  });
  it("extends up to (but not into) a shared-loc run", () => {
    const shared = { line: 1, startCol: 10, endCol: 12 };
    const r: GridRow = { name: "r", kind: "pitched", cells: [
      { value: "note", display: "C4", editable: true, loc: { line: 1, startCol: 5, endCol: 7 }, source: "C4", pitch: 60 },
      { value: "rest", display: ".", editable: true, loc: { line: 1, startCol: 8, endCol: 9 }, source: "." },
      { value: "rest", display: ".", editable: false, loc: shared, source: "2." },
      { value: "rest", display: ".", editable: false, loc: shared, source: "2." },
    ] };
    // extend to gate 4: step1 rest -> "_", steps 2-3 are a shared "2." run -> cap, untouched.
    expect(setGate(r, 0, 4)).toEqual({ line: 1, startCol: 5, endCol: 12, text: "C4 _ 2." });
  });
});

describe("setCellPitch", () => {
  it("rewrites an editable note cell to a new pitch name", () => {
    const c = { value: "note" as const, display: "", editable: true, loc: { line: 2, startCol: 5, endCol: 7 }, source: "C4", pitch: 60 };
    expect(setCellPitch(c, 62)).toEqual({ line: 2, startCol: 5, endCol: 7, text: "D4" });
  });
  it("returns null for a non-editable or non-note cell", () => {
    const rest = { value: "rest" as const, display: ".", editable: true, loc: { line: 2, startCol: 5, endCol: 6 }, source: "." };
    expect(setCellPitch(rest, 62)).toBeNull();
  });
});
