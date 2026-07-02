import { describe, it, expect } from "vitest";
import { applyEdit, isLineInsert, isLineDelete, type Edit } from "./edits";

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

describe("LineInsert", () => {
  it("inserts a new line after the given line, preserving separators", () => {
    const text = ["bpm 120", "kick x x x x"].join("\n");
    const out = applyEdit(text, { afterLine: 1, text: "fx delay wet 0.5" });
    expect(out).toBe(["bpm 120", "fx delay wet 0.5", "kick x x x x"].join("\n"));
  });
  it("afterLine 0 inserts at the top", () => {
    expect(applyEdit("kick x", { afterLine: 0, text: "bpm 120" })).toBe("bpm 120\nkick x");
  });
  it("inserts at end (afterLine = lastLine)", () => {
    expect(applyEdit("a\nb", { afterLine: 2, text: "arrange v c" })).toBe("a\nb\narrange v c");
  });
  it("preserves \\r\\n", () => {
    expect(applyEdit("a\r\nb", { afterLine: 1, text: "x" })).toBe("a\r\nx\r\nb");
  });
  it("isLineInsert discriminates", () => {
    expect(isLineInsert({ afterLine: 1, text: "x" })).toBe(true);
    expect(isLineInsert({ line: 1, startCol: 0, endCol: 1, text: "x" })).toBe(false);
  });
});

describe("LineDelete", () => {
  const text = "bpm 120\nlayer a = clip \"a.wav\"\n  at 0\n  at 8\n";
  it("deletes the addressed line", () => {
    expect(applyEdit(text, { deleteLine: 3 })).toBe("bpm 120\nlayer a = clip \"a.wav\"\n  at 8\n");
  });
  it("out-of-range line is a no-op (stale-span guard)", () => {
    expect(applyEdit(text, { deleteLine: 99 })).toBe(text);
    expect(applyEdit(text, { deleteLine: 0 })).toBe(text);
  });
  it("preserves CRLF separator", () => {
    const crlf = "a\r\nb\r\nc";
    expect(applyEdit(crlf, { deleteLine: 2 })).toBe("a\r\nc");
  });
  it("guard distinguishes the union", () => {
    const e: Edit = { deleteLine: 1 };
    expect(isLineDelete(e)).toBe(true);
    expect(isLineDelete({ afterLine: 1, text: "" })).toBe(false);
  });
});
