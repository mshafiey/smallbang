import { describe, it, expect } from "vitest";
import { parseTrack } from "./parser";
import type { SourceSpan } from "../ir/types";

// Helper: the exact source text a span covers.
function slice(text: string, loc: SourceSpan): string {
  return text.split(/\r?\n/)[loc.line - 1].slice(loc.startCol, loc.endCol);
}

describe("step + track provenance", () => {
  it("grid-string steps get per-char spans that slice back to the char", () => {
    const text = ["steps 4", "kick x.x."].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    const steps = ir.sections[0].tracks[0].steps;
    expect(slice(text, steps[0].loc!)).toBe("x");
    expect(slice(text, steps[1].loc!)).toBe(".");
    expect(slice(text, steps[2].loc!)).toBe("x");
  });

  it("spaced note tokens get token spans", () => {
    const text = ["steps 4", "lead C4 E4 G4 _"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    const steps = ir.sections[0].tracks[0].steps;
    expect(slice(text, steps[0].loc!)).toBe("C4");
    expect(slice(text, steps[1].loc!)).toBe("E4");
  });

  it("track loc is the row name token", () => {
    const text = ["steps 4", "kick x x x x"].join("\n");
    const ir = parseTrack(text, { source: true }).ir!;
    expect(slice(text, ir.sections[0].tracks[0].loc!)).toBe("kick");
  });

  it("default parse leaves step.loc undefined", () => {
    const ir = parseTrack(["steps 4", "kick x.x."].join("\n")).ir!;
    expect(ir.sections[0].tracks[0].steps[0].loc).toBeUndefined();
  });
});
