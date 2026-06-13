import { describe, it, expect } from "vitest";
import { diagnostics } from "./diagnostics";
describe("diagnostics", () => {
  it("maps a parse error to a whole-line range with the parser message", () => {
    const text = ["bpm 120", "kick x x x"].join("\n"); // 3 steps, default 16 -> error on line 2
    const d = diagnostics(text);
    expect(d).toHaveLength(1);
    expect(d[0].range.startLine).toBe(1); // 0-based: line 2
    expect(d[0].range.startCol).toBe(0);
    expect(d[0].range.endCol).toBe("kick x x x".length);
    expect(d[0].severity).toBe("error");
    expect(d[0].message).toMatch(/multiple of 16/);
  });
  it("a valid song has no diagnostics", () => {
    // default 16 steps -> a valid kick row needs a 16-step length
    expect(diagnostics(`bpm 120\nkick ${"x ".repeat(16).trim()}`)).toEqual([]);
  });
});
