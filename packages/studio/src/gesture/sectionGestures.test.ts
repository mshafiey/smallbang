// src/gesture/sectionGestures.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { deriveArrangementModel } from "../model/arrangementModel";
import { deriveGridModel } from "../model/gridModel";
import { applyEdit } from "../edit/edits";
import { setRepeat, addPlay, removePlay, autoSectionName, addSection, duplicateSection, removeSection } from "./sectionGestures";

const models = (text: string) => {
  const ir = parseTrack(text, { source: true }).ir!;
  return { arr: deriveArrangementModel(ir), grid: deriveGridModel(ir, text) };
};
const reparse = (text: string) => parseTrack(text, { source: true }).ir!;

describe("setRepeat", () => {
  const text = ["steps 4", "[verse x2]", "kick x x x x", "[chorus]", "kick x x x x", "arrange verse chorus"].join("\n");
  it("writes [name xN] for n>1", () => {
    const out = applyEdit(text, setRepeat(models(text).arr, 1, 4)!);
    expect(reparse(out).sections[1].repeat).toBe(4);
  });
  it("writes plain [name] for n=1", () => {
    const out = applyEdit(text, setRepeat(models(text).arr, 0, 1)!);
    expect(out).toContain("[verse]");
    expect(reparse(out).sections[0].repeat).toBe(1);
  });
  it("preserves a fade suffix", () => {
    const t2 = ["steps 4", "[drop x2 fade out]", "kick x x x x"].join("\n");
    const out = applyEdit(t2, setRepeat(models(t2).arr, 0, 3)!);
    expect(out).toContain("[drop x3 fade out]");
    expect(reparse(out).sections[0].fade).toBe("out");
  });
  it("clamps below 1 and is a no-op when unchanged", () => {
    const m = models(text).arr;
    const out = applyEdit(text, setRepeat(m, 0, 0)!); // clamps to 1
    expect(reparse(out).sections[0].repeat).toBe(1);
    expect(setRepeat(m, 0, 2)).toBeNull();            // already x2
  });
  it("returns null for an implicit headerless section", () => {
    const t3 = ["steps 4", "kick x x x x"].join("\n");
    expect(setRepeat(models(t3).arr, 0, 2)).toBeNull();
  });
});

describe("addPlay / removePlay", () => {
  const text = ["steps 4", "[verse]", "kick x x x x", "[chorus]", "kick x x x x", "arrange verse chorus"].join("\n");
  it("appends a duplicate play entry", () => {
    const out = applyEdit(text, addPlay(models(text).arr, "verse")!);
    expect(reparse(out).arrange).toEqual(["verse", "chorus", "verse"]);
  });
  it("creates the arrange line (seeded with the effective order) when absent", () => {
    const t2 = ["steps 4", "[verse]", "kick x x x x", "[chorus]", "kick x x x x"].join("\n");
    const out = applyEdit(t2, addPlay(models(t2).arr, "chorus")!);
    expect(reparse(out).arrange).toEqual(["verse", "chorus", "chorus"]);
  });
  it("rejects an unknown section name", () => {
    expect(addPlay(models(text).arr, "nope")).toBeNull();
  });
  it("removes one entry by index (duplicates survive)", () => {
    const t3 = ["steps 4", "[verse]", "kick x x x x", "arrange verse verse verse"].join("\n");
    const out = applyEdit(t3, removePlay(models(t3).arr, 1)!);
    expect(reparse(out).arrange).toEqual(["verse", "verse"]);
  });
  it("removing the last entry deletes the whole arrange line", () => {
    const t4 = ["steps 4", "[verse]", "kick x x x x", "arrange verse"].join("\n");
    const out = applyEdit(t4, removePlay(models(t4).arr, 0)!);
    expect(out).not.toContain("arrange");
    expect(reparse(out).arrange).toEqual([]); // engine falls back to section order
  });
  it("out-of-range index is null", () => {
    expect(removePlay(models(text).arr, 5)).toBeNull();
  });
});

describe("autoSectionName", () => {
  it("defaults to part, dedupes case-insensitively", () => {
    expect(autoSectionName([])).toBe("part");
    expect(autoSectionName(["Part", "part2"])).toBe("part3");
  });
  it("derives from a base name", () => {
    expect(autoSectionName(["main"], "main")).toBe("main2");
  });
});

describe("addSection", () => {
  const text = ["steps 4", "", "inst kick = preset kick808", "inst hat = preset hat808", "",
    "[main x2]", "kick x x x x", "hat x . x .", "", "arrange main"].join("\n");
  it("adds a header + one all-rests row per instrument and appends to arrange", () => {
    const { grid, arr } = models(text);
    const r = addSection(text, grid, arr)!;
    const out = applyEdit(text, r.edit);
    expect(r.name).toBe("part");
    const ir = reparse(out);
    expect(ir.sections.map((s) => s.name)).toEqual(["main", "part"]);
    expect(ir.sections[1].tracks.map((t) => t.name)).toEqual(["kick", "hat"]);
    expect(ir.sections[1].tracks.every((t) => t.steps.every((st) => st.type === "rest"))).toBe(true);
    expect(ir.arrange).toEqual(["main", "part"]);
    expect(out).toContain("kick . . . .");
  });
  it("creates the arrange line when absent (seeded with the old order)", () => {
    const t2 = ["steps 4", "[main]", "kick x x x x"].join("\n");
    const { grid, arr } = models(t2);
    const out = applyEdit(t2, addSection(t2, grid, arr)!.edit);
    expect(reparse(out).arrange).toEqual(["main", "part"]);
  });
});

describe("duplicateSection", () => {
  const text = ["steps 4", "[main x2 fade out]", "kick x x x x", "hat x . x .", "", "arrange main"].join("\n");
  it("copies rows verbatim under a fresh name, keeping repeat + fade, and appends to arrange", () => {
    const { grid, arr } = models(text);
    const r = duplicateSection(text, grid, arr, 0)!;
    const out = applyEdit(text, r.edit);
    expect(r.name).toBe("main2");
    const ir = reparse(out);
    expect(ir.sections.map((s) => s.name)).toEqual(["main", "main2"]);
    expect(ir.sections[1].repeat).toBe(2);
    expect(ir.sections[1].fade).toBe("out");
    expect(out.match(/kick x x x x/g)!.length).toBe(2);
    expect(ir.arrange).toEqual(["main", "main2"]);
  });
  it("returns null for an implicit headerless section", () => {
    const t2 = "steps 4\nkick x x x x";
    const { grid, arr } = models(t2);
    expect(duplicateSection(t2, grid, arr, 0)).toBeNull();
  });
});

describe("removeSection", () => {
  const text = ["steps 4", "", "[a]", "kick x x x x", "", "[b]", "kick x . x .", "", "arrange a b a"].join("\n");
  it("removes the lines and every arrange occurrence", () => {
    const { grid, arr } = models(text);
    const out = applyEdit(text, removeSection(text, grid, arr, 0)!);
    const ir = reparse(out);
    expect(ir.sections.map((s) => s.name)).toEqual(["b"]);
    expect(ir.arrange).toEqual(["b"]);
    expect(out).not.toContain("[a]");
    expect(out).not.toContain("x x x x");
  });
  it("deletes the arrange line when it would become empty", () => {
    const t2 = ["steps 4", "[a]", "kick x x x x", "[b]", "kick x . x .", "arrange a"].join("\n");
    const { grid, arr } = models(t2);
    const out = applyEdit(t2, removeSection(t2, grid, arr, 0)!);
    expect(out).not.toContain("arrange");
    expect(reparse(out).sections.map((s) => s.name)).toEqual(["b"]);
  });
  it("refuses to remove the last remaining section", () => {
    const t3 = ["steps 4", "[only]", "kick x x x x"].join("\n");
    const { grid, arr } = models(t3);
    expect(removeSection(t3, grid, arr, 0)).toBeNull();
  });
  it("round-trips on CRLF documents", () => {
    const t4 = ["steps 4", "[a]", "kick x x x x", "[b]", "kick x . x .", "arrange a b"].join("\r\n");
    const { grid, arr } = models(t4);
    const out = applyEdit(t4, removeSection(t4, grid, arr, 0)!);
    expect(out).toContain("\r\n");
    expect(reparse(out).sections.map((s) => s.name)).toEqual(["b"]);
  });
});

describe("sections with interleaved non-row lines", () => {
  // fx lines (and lane blocks) are position-independent in the grammar: they may legally sit
  // between two rows of a section. Copy/delete must refuse rather than touch them.
  const text = ["steps 4", "[main]", "kick x x x x", "fx delay time 0.3", "hat x . x .", "",
    "[b]", "kick x x x x", "", "arrange main b"].join("\n");
  it("removeSection refuses when an fx line sits between the rows", () => {
    const { grid, arr } = models(text);
    expect(removeSection(text, grid, arr, 0)).toBeNull();
  });
  it("duplicateSection refuses too", () => {
    const { grid, arr } = models(text);
    expect(duplicateSection(text, grid, arr, 0)).toBeNull();
  });
  it("comment and blank lines between rows are still fine", () => {
    const t2 = ["steps 4", "[main]", "kick x x x x", "# groove", "", "hat x . x .", "",
      "[b]", "kick x x x x", "", "arrange main b"].join("\n");
    const { grid, arr } = models(t2);
    const out = applyEdit(t2, removeSection(t2, grid, arr, 0)!);
    const ir = reparse(out);
    expect(ir.sections.map((s) => s.name)).toEqual(["b"]);
    expect(out).not.toContain("# groove");
  });
});
