import { describe, it, expect } from "vitest";
import { buildPlayheadMap } from "./playheadMap";

describe("buildPlayheadMap", () => {
  it("maps a grid row to one cell per character with firing on x", () => {
    const text = "[a x1]\nkick  x..x\n";
    const a = buildPlayheadMap(text).get("a")!;
    expect(a.rows[0].name).toBe("kick");
    expect(a.rows[0].cells).toHaveLength(4);
    expect(a.rows[0].cells[0].firing).toBe(true);
    expect(a.rows[0].cells[1].firing).toBe(false);
    const c0 = a.rows[0].cells[0];
    expect(text.slice(c0.from, c0.to)).toBe("x");
    const c3 = a.rows[0].cells[3];
    expect(text.slice(c3.from, c3.to)).toBe("x");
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
    const drop = map.get("drop")!;
    expect(text.slice(drop.blockFrom, drop.blockFrom + 1)).toBe("[");
    expect(drop.rows[0].name).toBe("hat");
  });

  it("wraps headerless rows under 'main'", () => {
    const map = buildPlayheadMap("kick  x..x\n");
    expect(map.get("main")!.rows[0].name).toBe("kick");
  });

  it("skips inst definition lines (no phantom row)", () => {
    const text = "[a x1]\ninst lead = saw\nlead  A1 . A1 .\n";
    const a = buildPlayheadMap(text).get("a")!;
    expect(a.rows.map((r) => r.name)).toEqual(["lead"]);
  });

  it("skips use directive lines (no phantom row)", () => {
    const text = "[a x1]\nuse kit synthwave\nlead  A1 . A1 .\n";
    const a = buildPlayheadMap(text).get("a")!;
    expect(a.rows.map((r) => r.name)).toEqual(["lead"]);
  });
});
