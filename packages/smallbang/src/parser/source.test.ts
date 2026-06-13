import { describe, it, expect } from "vitest";
import { parseTrack } from "./parser";
import { tokenColumns, gridColumns, leadingWs } from "./source";

describe("tokenColumns", () => {
  it("returns [start,end) for whitespace-delimited tokens", () => {
    expect(tokenColumns("bpm 120")).toEqual([
      { token: "bpm", startCol: 0, endCol: 3 },
      { token: "120", startCol: 4, endCol: 7 },
    ]);
  });
  it("respects a non-zero fromCol (skips tokens before it)", () => {
    expect(tokenColumns("bpm 120", 4)).toEqual([
      { token: "120", startCol: 4, endCol: 7 },
    ]);
  });
  it("naturally skips leading whitespace at fromCol 0", () => {
    expect(tokenColumns("  0 120")).toEqual([
      { token: "0", startCol: 2, endCol: 3 },
      { token: "120", startCol: 4, endCol: 7 },
    ]);
  });
});

describe("gridColumns", () => {
  it("maps each grid char to a 1-wide span at the right column", () => {
    // grid "x.x" starting at column 5 on line 3
    expect(gridColumns("x.x", 3, 5)).toEqual([
      { line: 3, startCol: 5, endCol: 6 },
      { line: 3, startCol: 6, endCol: 7 },
      { line: 3, startCol: 7, endCol: 8 },
    ]);
  });
});

describe("leadingWs", () => {
  it("counts leading whitespace", () => {
    expect(leadingWs("  x")).toBe(2);
    expect(leadingWs("x")).toBe(0);
  });
});

describe("source flag plumbing", () => {
  const text = ["bpm 120", "steps 4", "kick x x x x"].join("\n");

  it("default parse populates no loc anywhere (byte-identical contract)", () => {
    const a = parseTrack(text);
    const b = parseTrack(text); // determinism baseline
    expect(JSON.stringify(a.ir)).toEqual(JSON.stringify(b.ir));
    // No provenance keys exist on the default IR.
    expect(JSON.stringify(a.ir)).not.toMatch(
      /"loc"|"bodyLoc"|"targetLoc"|"valueLoc"|"timeLoc"|"noteLoc"|"durLoc"|"paramLocs"|"headerLocs"|"fxLocs"|"scaleLoc"|"arrangeLoc"|"arrangeTokenLocs"/
    );
  });

  it("accepts { source: true } without throwing and still parses", () => {
    const r = parseTrack(text, { source: true });
    expect(r.errors).toEqual([]);
    expect(r.ir).not.toBeNull();
  });
});
