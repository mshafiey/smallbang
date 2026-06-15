import { describe, it, expect } from "vitest";
import { applyEditToText, safeRel } from "./studioPanelCore";

describe("applyEditToText", () => {
  it("applies a one-line replacement edit", () => {
    const next = applyEditToText("tempo 120\n", { line: 1, startCol: 6, endCol: 9, text: "128" });
    expect(next).toBe("tempo 128\n");
  });
  it("applies a replaceAll edit", () => {
    expect(applyEditToText("anything", { replaceAll: "new" })).toBe("new");
  });
});

describe("safeRel", () => {
  it("accepts a path inside the folder", () => { expect(safeRel("packs/x/pack.track")).toBe("packs/x/pack.track"); });
  it("rejects an escaping path", () => { expect(safeRel("../secrets.txt")).toBeNull(); });
  it("rejects an absolute path", () => { expect(safeRel("/etc/passwd")).toBeNull(); });
  it("rejects a mid-path dotdot", () => { expect(safeRel("foo/../bar")).toBeNull(); });
  it("rejects double traversal", () => { expect(safeRel("a/../../b")).toBeNull(); });
  it("rejects backslash dotdot", () => { expect(safeRel("a\\..\\b")).toBeNull(); });
  it("accepts an empty string", () => { expect(safeRel("")).toBe(""); });
  it("accepts a single dot", () => { expect(safeRel(".")).toBe("."); });
});
