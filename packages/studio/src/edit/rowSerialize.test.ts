import { describe, it, expect } from "vitest";
import { serializeRow } from "./rowSerialize";
import type { GridRow } from "../model/gridModel";

// Helper: build a token-form row on line 1 with the given source tokens starting at col `start`.
function row(tokens: string[], start = 5): GridRow {
  let col = start;
  const cells = tokens.map((tok) => {
    const loc = { line: 1, startCol: col, endCol: col + tok.length };
    col += tok.length + 1; // one space between tokens
    return { value: "other" as const, display: tok, loc, editable: true, source: tok };
  });
  return { name: "bass", kind: "pitched", cells };
}

describe("serializeRow", () => {
  it("replaces the step-token span with overridden tokens, keeping others verbatim", () => {
    const r = row(["1", ".", "3", "."]); // cols 5..12
    const edit = serializeRow(r, new Map([[1, "5"]]));
    expect(edit).toEqual({ line: 1, startCol: 5, endCol: 12, text: "1 5 3 ." });
  });

  it("returns null when a targeted cell has no loc", () => {
    const r = row(["1", "."]);
    r.cells[1].loc = undefined;
    expect(serializeRow(r, new Map([[1, "5"]]))).toBeNull();
  });

  it("emits a shared-loc run once (does not duplicate it)", () => {
    // cells 1 and 2 share one source token "3." (a '3 rests' run) at cols 7..9
    const shared = { line: 1, startCol: 7, endCol: 9 };
    const r: GridRow = { name: "d", kind: "drum", cells: [
      { value: "hit", display: "x", loc: { line: 1, startCol: 5, endCol: 6 }, editable: true, source: "x" },
      { value: "rest", display: ".", loc: shared, editable: false, source: "3." },
      { value: "rest", display: ".", loc: shared, editable: false, source: "3." },
    ] };
    const edit = serializeRow(r, new Map()); // no overrides = faithful round-trip
    expect(edit).toEqual({ line: 1, startCol: 5, endCol: 9, text: "x 3." });
  });

  it("rejects an override that targets a shared-loc (non-individually-editable) cell", () => {
    const shared = { line: 1, startCol: 5, endCol: 7 };
    const r: GridRow = { name: "d", kind: "drum", cells: [
      { value: "rest", display: ".", loc: shared, editable: false, source: "3." },
      { value: "rest", display: ".", loc: shared, editable: false, source: "3." },
    ] };
    expect(serializeRow(r, new Map([[0, "x"]]))).toBeNull();
  });
});
