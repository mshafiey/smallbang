// src/gesture/sectionGestures.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang";
import { deriveArrangementModel } from "../model/arrangementModel";
import { deriveGridModel } from "../model/gridModel";
import { applyEdit } from "../edit/edits";
import { setRepeat, addPlay, removePlay } from "./sectionGestures";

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
