import { describe, it, expect } from "vitest";
import { applyEdit } from "./edits";

describe("applyEdit", () => {
  it("replaces the span on the target line, leaving other lines untouched", () => {
    const text = ["bpm 120", "kick x.x."].join("\n");
    // replace the first cell "x" (line 2, cols 5..6) with "."
    const out = applyEdit(text, { line: 2, startCol: 5, endCol: 6, text: "." });
    expect(out).toBe(["bpm 120", "kick ..x."].join("\n"));
  });
  it("can replace a multi-char token (C4 -> E4)", () => {
    const text = "lead C4 E4";
    expect(applyEdit(text, { line: 1, startCol: 5, endCol: 7, text: "E4" })).toBe("lead E4 E4");
  });
  it("preserves \\r\\n line endings if present", () => {
    const text = "a\r\nkick x";
    expect(applyEdit(text, { line: 2, startCol: 5, endCol: 6, text: "." })).toBe("a\r\nkick .");
  });
});
