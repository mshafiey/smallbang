import { describe, it, expect } from "vitest";
import { parseTrack } from "./parser";

const body = "\n[a x1]\nx C3 . . . . . . . . . . . . . . .\n";

describe("instrument source-expression provenance", () => {
  it("wave source: span covers the wave token, text is verbatim (alias preserved)", () => {
    const ir = parseTrack(`inst x = saw cutoff 800${body}`, { source: true }).ir!;
    const s = ir.instruments.x;
    expect(s.sourceText).toBe("saw");
    // line 1: "inst x = saw cutoff 800" -> "saw" at cols 9..12
    expect(s.sourceLoc).toEqual({ line: 1, startCol: 9, endCol: 12 });
  });
  it("preset source: span covers `preset NAME` (two tokens)", () => {
    const ir = parseTrack(`inst b = preset pluck cutoff 800${body}`, { source: true }).ir!;
    const s = ir.instruments.b;
    expect(s.sourceText).toBe("preset pluck");
    expect(s.sourceLoc).toEqual({ line: 1, startCol: 9, endCol: 21 });
  });
  it("sample source: span covers `sample NAME`", () => {
    const ir = parseTrack(`inst k = sample 808clap${body}`, { source: true }).ir!;
    const s = ir.instruments.k;
    expect(s.sourceText).toBe("sample 808clap");
    expect(s.sourceLoc).toEqual({ line: 1, startCol: 9, endCol: 23 });
  });
  it("glued `=saw` steps past the `=` so the span covers only the source", () => {
    const ir = parseTrack(`inst x =saw${body}`, { source: true }).ir!;
    const s = ir.instruments.x;
    expect(s.sourceText).toBe("saw");
    expect(s.sourceLoc).toEqual({ line: 1, startCol: 8, endCol: 11 });
  });
  it("absent without { source: true }", () => {
    const ir = parseTrack(`inst x = saw${body}`).ir!;
    expect(ir.instruments.x.sourceLoc).toBeUndefined();
    expect(ir.instruments.x.sourceText).toBeUndefined();
  });
});
