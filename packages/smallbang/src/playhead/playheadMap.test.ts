import { describe, it, expect } from "vitest";
import { buildPlayheadMap, selectActiveCells } from "./playheadMap";

describe("buildPlayheadMap", () => {
  it("maps a grid row to one cell per character with firing on x", () => {
    const text = "[a x1]\nkick  x..x\n";
    const a = buildPlayheadMap(text).get("a")!;
    expect(a.rows[0].name).toBe("kick");
    expect(a.rows[0].cells).toHaveLength(4);
    expect(a.rows[0].cells[0].firing).toBe(true);
    expect(a.rows[0].cells[1].firing).toBe(false);
    expect(text.slice(a.rows[0].cells[0].from, a.rows[0].cells[0].to)).toBe("x");
    expect(text.slice(a.rows[0].cells[3].from, a.rows[0].cells[3].to)).toBe("x");
  });

  it("maps a note/token row to one cell per token with firing on notes", () => {
    const text = "[a x1]\nbass  A1 . C2 _\n";
    const cells = buildPlayheadMap(text).get("a")!.rows[0].cells;
    expect(cells).toHaveLength(4);
    expect(text.slice(cells[0].from, cells[0].to)).toBe("A1");
    expect(cells[0].firing).toBe(true);
    expect(cells[1].firing).toBe(false);
    expect(text.slice(cells[2].from, cells[2].to)).toBe("C2");
    expect(cells[2].firing).toBe(true);
    expect(cells[3].firing).toBe(false);
  });

  it("gives a 32-token row 32 cells", () => {
    const text = "[a x1]\nbass  " + "A1 . ".repeat(16).trim() + "\n";
    expect(buildPlayheadMap(text).get("a")!.rows[0].cells).toHaveLength(32);
  });

  it("keys multiple sections and records block ranges", () => {
    const text = "[intro x1]\nkick  x..x\n\n[drop x1]\nhat   x.x.\n";
    const map = buildPlayheadMap(text);
    expect([...map.keys()]).toEqual(["intro", "drop"]);
    expect(text.slice(map.get("drop")!.blockFrom, map.get("drop")!.blockFrom + 1)).toBe("[");
  });

  it("wraps headerless rows under 'main'", () => {
    expect(buildPlayheadMap("kick  x..x\n").get("main")!.rows[0].name).toBe("kick");
  });

  it("skips inst and use lines (no phantom row)", () => {
    const text = "[a x1]\ninst lead = saw\nuse kit synthwave\nlead  A1 . A1 .\n";
    expect(buildPlayheadMap(text).get("a")!.rows.map((r) => r.name)).toEqual(["lead"]);
  });

  it("computes correct offsets for CRLF documents", () => {
    const text = "[a x1]\r\nkick  x..x\r\n";
    const cells = buildPlayheadMap(text).get("a")!.rows[0].cells;
    expect(text.slice(cells[0].from, cells[0].to)).toBe("x");
    expect(text.slice(cells[3].from, cells[3].to)).toBe("x");
  });
});

describe("selectActiveCells", () => {
  it("selects the active cell per row by posInSection", () => {
    const map = buildPlayheadMap("[a x1]\nkick  x..x\nhat   ..x.\n");
    const a0 = selectActiveCells(map, "a", 0)!;
    expect(a0.cells[0].firing).toBe(true);  // kick step 0 = x
    expect(a0.cells[1].firing).toBe(false); // hat  step 0 = .
    const a2 = selectActiveCells(map, "a", 2)!;
    expect(a2.cells[0].firing).toBe(false); // kick step 2 = .
    expect(a2.cells[1].firing).toBe(true);  // hat  step 2 = x
  });

  it("wraps posInSection per row length", () => {
    const map = buildPlayheadMap("[a x1]\nkick  x.x.\n"); // cells: x(0) .(1) x(2) .(3)
    const at5 = selectActiveCells(map, "a", 5)!;          // 5 % 4 = 1
    expect(at5.cells[0].firing).toBe(false);
    expect(at5.cells[0].from).toBe(selectActiveCells(map, "a", 1)!.cells[0].from);
  });

  it("returns the section block range in sectionFrom/sectionTo", () => {
    const text = "[a x1]\nkick  x..x\n";
    const result = selectActiveCells(buildPlayheadMap(text), "a", 0)!;
    expect(text.slice(result.sectionFrom, result.sectionFrom + 1)).toBe("[");
    expect(result.sectionTo).toBeGreaterThan(result.sectionFrom);
  });

  it("returns null for an unknown section", () => {
    expect(selectActiveCells(buildPlayheadMap("[a x1]\nkick  x..x\n"), "z", 0)).toBeNull();
  });
});
