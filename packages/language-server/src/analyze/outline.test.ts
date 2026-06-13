// packages/language-server/src/analyze/outline.test.ts
import { describe, it, expect } from "vitest";
import { outline } from "./outline";
describe("outline", () => {
  it("emits section/instrument/track symbols with 0-based lines", () => {
    const text = ["inst lead = saw", "[verse]", "lead C4 _ _ _", "steps 4"].join("\n");
    const syms = outline(text);
    expect(syms.find((s) => s.kind === "instrument" && s.name === "lead")).toBeTruthy();
    expect(syms.find((s) => s.kind === "section" && s.name === "verse")).toBeTruthy();
    expect(syms.find((s) => s.kind === "track" && s.name === "lead")).toBeTruthy();
    // instrument on line 0
    expect(syms.find((s) => s.kind === "instrument")!.line).toBe(0);
  });
  it("invalid song yields no symbols", () => {
    expect(outline("kick x x x")).toEqual([]); // parse error -> ir null
  });
});
