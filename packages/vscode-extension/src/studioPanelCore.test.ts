import { describe, it, expect } from "vitest";
import { applyEditToText, safeRel, projectLayerList, projectClipList } from "./studioPanelCore";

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

describe("projectLayerList", () => {
  it("returns indexed note/clip layers with gain/pan/file from a .sb", () => {
    // gain/pan live in the `mix` block (not on the layer line) — that is real .sb syntax.
    // Bare numbers and dB-suffixed numbers are both accepted by the parser.
    const sb = `bpm 120\nlayer drums = "drums.track"\nlayer bass = "bass.track"\nmix\n  drums gain 0dB pan 0\n  bass gain -3dB pan 0.5\n`;
    const layers = projectLayerList(sb);
    expect(layers).toEqual([
      { index: 0, name: "drums", file: "drums.track", gain: 0, pan: 0, kind: "note" },
      { index: 1, name: "bass", file: "bass.track", gain: -3, pan: 0.5, kind: "note" },
    ]);
  });
  it("returns [] when the project does not parse", () => {
    expect(projectLayerList("not a project")).toEqual([]);
  });
});

describe("projectClipList", () => {
  it("returns clip layers with file, lane gain/pan, and placements from a .sb", () => {
    const sb = `bpm 120\nlayer drums = "drums.track"\nlayer vox = clip "vocal.wav" at 0 gain -3 pan 0.2 loop\n`;
    expect(projectClipList(sb)).toEqual([
      { index: 1, name: "vox", file: "vocal.wav", gain: -3, pan: 0.2, placements: [{ atBeat: 0, loop: true }] },
    ]);
  });
  it("carries all placements for a block-form clip", () => {
    const text = [`bpm 120`, `layer v = clip "v.wav"`, `  at 0`, `  at 8 gain -3`].join("\n");
    expect(projectClipList(text)[0].placements).toEqual([{ atBeat: 0 }, { atBeat: 8, gain: -3 }]);
  });
  it("returns [] when no clip layers / unparseable", () => {
    expect(projectClipList(`bpm 120\nlayer a = "a.track"\n`)).toEqual([]);
    expect(projectClipList("nope")).toEqual([]);
  });
});
