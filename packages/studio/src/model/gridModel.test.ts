// packages/studio/src/model/gridModel.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { deriveGridModel } from "./gridModel";

describe("deriveGridModel", () => {
  it("maps a drum row to editable cells with values + loc", () => {
    const ir = parseTrack("steps 4\nkick x.x.", { source: true }).ir!;
    const m = deriveGridModel(ir);
    const row = m.sections[0].rows[0];
    expect(row.name).toBe("kick");
    expect(row.cells.map((c) => c.value)).toEqual(["hit", "rest", "hit", "rest"]);
    expect(row.cells[0].editable).toBe(true);
    expect(row.cells[0].loc).toBeTruthy();
  });
  it("marks cycle/roll/shared-loc cells as not editable (edit-in-code)", () => {
    // <x o> = cycle; x*2 = a roll (single step, roll suffix); trailing rests are plain.
    const cells = deriveGridModel(parseTrack("steps 4\nhat <x o> x*2 . .", { source: true }).ir!)
      .sections[0].rows[0].cells;
    expect(cells[0].editable).toBe(false); // <x o> cycle
    expect(cells[1].editable).toBe(false); // x*2 roll
    expect(cells[2].editable).toBe(true);  // plain rest
    expect(cells[3].editable).toBe(true);  // plain rest

    // A count token like `3.` expands to 3 cells that SHARE one source loc -> none editable.
    const shared = deriveGridModel(parseTrack("steps 4\nkick 3. x", { source: true }).ir!)
      .sections[0].rows[0].cells;
    expect(shared.slice(0, 3).every((c) => c.editable)).toBe(false); // shared-loc run
    expect(shared[3].editable).toBe(true); // the lone trailing hit
  });
  it("populates the verbatim source token per cell when text is supplied", () => {
    const text = "steps 4\nhat <x o> x*2 . .";
    const cells = deriveGridModel(parseTrack(text, { source: true }).ir!, text).sections[0].rows[0].cells;
    expect(cells[0].source).toBe("<x o>"); // read-only cycle shows its source token
    expect(cells[1].source).toBe("x*2");   // read-only roll shows its source token
    expect(cells[2].source).toBe(".");
  });
  it("leaves source undefined when no text is supplied", () => {
    const cells = deriveGridModel(parseTrack("steps 2\nkick x .", { source: true }).ir!).sections[0].rows[0].cells;
    expect(cells[0].source).toBeUndefined();
  });
  it("derives a model from valid IR (steps reflects the parsed grid length)", () => {
    const ir = parseTrack("steps 4\nkick x x x x", { source: true }).ir!;
    expect(deriveGridModel(ir).steps).toBe(4);
  });
  it("exposes the song scale on the grid model", () => {
    const { ir } = parseTrack("scale A minor\nsteps 4\nbass 1 . 3 .\n", { source: true });
    const g = deriveGridModel(ir!, "scale A minor\nsteps 4\nbass 1 . 3 .\n");
    expect(g.scale).toEqual({ root: "A", flavour: "minor" });
  });
  it("sections carry the header loc (line of the [name] header)", () => {
    const ir = parseTrack("steps 4\n\n[main]\nkick x . x .", { source: true }).ir!;
    const g = deriveGridModel(ir);
    expect(g.sections[0].loc?.line).toBe(3);
  });
  it("note cells carry the full pitches array (single note -> 1 element)", () => {
    const ir = parseTrack("steps 4\n\n[a]\nlead C4 . C4+E4+G4 .", { source: true }).ir!;
    const row = deriveGridModel(ir).sections[0].rows[0];
    expect(row.cells[0].pitches).toEqual([60]);
    expect(row.cells[2].pitches).toEqual([60, 64, 67]);
  });
  it("a clean chord is chordEditable (and not editable); a single note is the reverse", () => {
    const ir = parseTrack("steps 4\n\n[a]\nlead C4 . C4+E4+G4 .", { source: true }).ir!;
    const row = deriveGridModel(ir).sections[0].rows[0];
    expect(row.cells[0]).toMatchObject({ editable: true, chordEditable: false });
    expect(row.cells[2]).toMatchObject({ editable: false, chordEditable: true });
  });
  it("a chord with a roll modifier is NOT chordEditable", () => {
    const ir = parseTrack("steps 4\n\n[a]\nlead C4+E4+G4*2 . . .", { source: true }).ir!;
    const cell = deriveGridModel(ir).sections[0].rows[0].cells[0];
    expect(cell.chordEditable).toBe(false);
  });
  // NOTE: the brief's suggested shared-loc chord fixture (`C4+E4+G4 x2`) does not parse in this
  // grammar — count shorthand (`COUNT_RE` in parser/steps.ts) only matches `\d+[._oxX]`, a single
  // base char, never a `+`-joined chord token. There is also no other construct (groups `<>`/`[]`
  // produce one `cycle`/`choice` step, not multiple shared-loc steps; `fast`/`slow` transforms drop
  // `loc` entirely) that yields two chord steps sharing one loc. Per the brief's decision rule, this
  // "shared-loc chord run is NOT chordEditable" test is omitted — see task-2-report.md.
});
